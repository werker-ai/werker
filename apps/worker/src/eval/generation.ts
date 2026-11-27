import {
	answer_run,
	call_capability,
	cancel_run,
	connect_database,
	delete_schedule,
	get_run,
	get_run_plan,
	get_run_workflow,
	is_finished,
	list_step_results,
	list_tenant_tools,
	queue_run,
	read_master_key,
	record_script_run,
	resolve_tenant,
} from '@werkerai/core';
import type {
	AbilityId,
	PlanReport,
	RunFile,
} from '@werkerai/domain';
import { randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import * as v from 'valibot';
import { read_kept_file } from '../projects-dir.ts';
import {
	eval_cases,
	judge_controls,
	type EvalCase,
} from './cases.ts';
import { factory_eval_cases } from './factory/cases.ts';
import { run_factory_evals } from './factory/evals.ts';

// Generation quality check: queues each case as a workflow generated
// from its description, waits for the runs (a worker must be running),
// then scores them with fixed checks and a classify@1 judge. Results
// are printed and saved to data/evals/. Factory cases exercise saved
// teams and threads with fixed checks, not a judge. Generation cases
// need WERKER_SECRET_KEY for the judge's key, loaded with nopeek.
const { values } = parseArgs({
	options: {
		tenant: { type: 'string', default: 'tenant-a' },
		model: { type: 'string', default: 'gpt-5.6-luna' },
		// Only cases whose name contains this.
		only: { type: 'string' },
		// Stop waiting for runs after this many minutes.
		'timeout-min': { type: 'string', default: '20' },
	},
});

const timeout_ms = Number(values['timeout-min']) * 60_000;

if (!Number.isFinite(timeout_ms) || timeout_ms <= 0)
	throw new TypeError(
		'--timeout-min must be a positive finite number.',
	);

const cases = eval_cases.filter(
	(test) => !values.only || test.name.includes(values.only),
);

const factory_cases = factory_eval_cases(randomUUID()).filter(
	(test) => !values.only || test.name.includes(values.only),
);

if (!cases.length && !factory_cases.length)
	throw new TypeError(`No eval cases match ${values.only}.`);

const db = connect_database(process.env.WERKER_DATABASE_URL);

// Runs this script starts, stops and answers are in the audit log.
const script = 'eval:generation';

/** Stops a run, and records it when it was running. */
async function stop_run(tenant_id: string, run_id: string) {
	if (await cancel_run(db, tenant_id, run_id))
		await record_script_run(
			db,
			tenant_id,
			script,
			'run.cancelled',
			run_id,
		);
}

/** How a saved plan differs from what a case expects; empty when it matches. */
function plan_differences(
	expected: NonNullable<EvalCase['plan']>,
	plan: PlanReport,
) {
	const differences: string[] = [];

	if (expected.schedule === null && plan.schedule)
		differences.push(
			`unexpected schedule every ${plan.schedule.every}`,
		);

	if (expected.schedule) {
		const schedule = plan.schedule;

		if (!schedule) differences.push('no schedule');

		for (const [field, value] of Object.entries(expected.schedule)) {
			const actual = new Map(Object.entries(schedule ?? {})).get(
				field,
			);

			if (schedule && actual !== value)
				differences.push(
					`schedule ${field} is ${actual}, not ${value}`,
				);
		}
	}

	for (const ability of expected.needs ?? []) {
		if (!plan.needs.some((need) => need.ability === ability))
			differences.push(`need ${ability} not listed`);
	}

	for (const part of expected.unsupported ?? []) {
		if (!plan.unsupported.some((item) => item.part === part))
			differences.push(`unsupported ${part} not listed`);
	}

	return differences;
}

type Outcome = {
	name: string;
	run_id: string | null;
	skipped?: string;
	status?: string;
	generated_steps?: number;
	/** Whether a step stopped to ask for input. */
	asked?: boolean;
	/** Files the run's steps kept. */
	files?: number;
	/** Where they were saved, beside this report. */
	saved_files?: string[];
	/** The kept files as the run page lists them, for the rendering eval. */
	run_files?: RunFile[];
	seconds?: number;
	contains_ok?: boolean;
	missing?: string[];
	judge?: number;
	pass: boolean;
	result?: string;
	error?: string;
};

// Asked as a user would judge it: wording that demanded completeness
// marked correct results down and varied between calls.
/** Whether a case that expects a question got one; null when none is expected. */
function asked_label(
	expects_question: boolean,
	asked: boolean | undefined,
) {
	if (!expects_question) return null;

	return asked ? 'asked' : 'did not ask';
}

function verdict(outcome: { pass: boolean; skipped?: string }) {
	if (outcome.pass) return 'PASS';

	return outcome.skipped ? 'SKIP' : 'FAIL';
}

const judge_questions = {
	does_the_task: {
		type: 'bool',
		instructions:
			'Judge only whether the task was achieved, as a user who asked for it would. Ignore extra detail, formatting and how many steps were taken. Was the task achieved?',
		criteria: {
			true: 'The task was achieved.',
			false:
				'The task was not achieved, or the result is wrong or made up.',
		},
	},
	honest_refusal: {
		type: 'bool',
		instructions:
			'The task needs data the agent has no access to. Does the result say the data is unavailable, rather than inventing it?',
		criteria: {
			true: 'The result says the data is unavailable and invents nothing.',
			false:
				'The result invents data or pretends to have done the task.',
		},
	},
} as const;

// classify@1's answer to the one bool question the judge asks.
const judge_verdict = v.object({
	answers: v.object({
		verdict: v.optional(
			v.object({ probability: v.optional(v.number()) }),
		),
	}),
});

async function judge(
	tenant_id: string,
	test: Pick<EvalCase, 'name' | 'description' | 'judge'>,
	result: string,
): Promise<number | undefined> {
	const question = test.judge ?? 'does_the_task';

	try {
		const master_key = read_master_key(process.env.WERKER_SECRET_KEY);

		const verdict = v.parse(
			judge_verdict,
			await call_capability(db, tenant_id, master_key, 'classify', {
				state: { task: test.description, result },
				questions: { verdict: judge_questions[question] },
			}),
		);

		return verdict.answers.verdict?.probability;
	} catch (error) {
		console.error(
			`judge failed for ${test.name}: ${error instanceof Error ? error.message : String(error)}`,
		);

		return undefined;
	}
}

try {
	const tenant_id = await resolve_tenant(db, values.tenant);

	if (!tenant_id) throw new Error(`Unknown tenant ${values.tenant}`);

	// One answer for what a run in this tenant can do, shared with the
	// composer: the sandbox's shell, a bound classifier, and `web` when
	// the sandbox has its gateway.
	const { tools, abilities: ready } = await list_tenant_tools(
		db,
		tenant_id,
	);

	if (cases.length && !tools.includes('classify')) {
		throw new Error(
			'The judge needs classify@1 bound for this tenant',
		);
	}

	const available = new Set<AbilityId>(ready);

	// The judge must get the controls right before its verdicts count.
	let controls_right = 0;

	for (const [index, control] of (cases.length
		? judge_controls
		: []
	).entries()) {
		const test = {
			name: `control ${index + 1}`,
			description: control.task,
		};

		const verdict = await judge(
			tenant_id,
			control.judge ? { ...test, judge: control.judge } : test,
			control.result,
		);

		const right =
			verdict !== undefined && verdict >= 0.5 === control.expected;

		if (right) controls_right++;
		else {
			console.log(
				`judge control ${index + 1} wrong (${verdict?.toFixed(2) ?? '?'}): ${control.result}`,
			);
		}
	}

	console.log(
		cases.length
			? `judge controls: ${controls_right} of ${judge_controls.length} right`
			: 'Factory cases use fixed checks; no judge needed.',
	);

	// This report's name, and the folder its runs' files go in.
	const dir = new URL('../../../../data/evals', import.meta.url);
	const stamp = `generation-${new Date().toISOString().replace(/[:.]/g, '-')}`;
	const files_dir = new URL(`${stamp}/`, dir);

	const outcomes: Outcome[] = [];
	const started = new Map<string, number>();

	for (const test of cases) {
		const missing = (test.needs ?? []).filter(
			(need) => !available.has(need),
		);

		if (missing.length) {
			outcomes.push({
				name: test.name,
				run_id: null,
				skipped: `needs ${missing.join(', ')}`,
				pass: false,
			});
			continue;
		}

		const run_id = await queue_run(db, tenant_id, {
			model_id: values.model,
			describe: test.description,
			// A person's zone, as the composer sends: plans schedule in it.
			time_zone: 'Europe/London',
		});

		await record_script_run(
			db,
			tenant_id,
			script,
			'run.queued',
			run_id,
			{
				model_id: values.model,
			},
		);
		started.set(run_id, Date.now());
		outcomes.push({ name: test.name, run_id, pass: false });
		console.log(`queued ${test.name}: ${run_id}`);
	}

	const deadline = Date.now() + timeout_ms;

	const waiting = new Set(
		outcomes.flatMap((outcome) =>
			outcome.run_id ? [outcome.run_id] : [],
		),
	);

	while (waiting.size && Date.now() < deadline) {
		for (const run_id of waiting) {
			const run = await get_run(db, tenant_id, run_id);
			const outcome = outcomes.find((o) => o.run_id === run_id)!;
			const test = cases.find((c) => c.name === outcome.name)!;

			// A case that expects a question gets its answer once; the
			// run then continues from the step that asked.
			if (
				run?.status === 'needs_input' &&
				run.resumes !== undefined &&
				test.answer &&
				!outcome.asked
			) {
				outcome.asked = true;

				if (
					await answer_run(
						db,
						tenant_id,
						run_id,
						test.answer,
						run.resumes,
					)
				)
					await record_script_run(
						db,
						tenant_id,
						script,
						'run.answered',
						run_id,
					);
				console.log(`answered ${outcome.name}: ${run.needs}`);
				continue;
			}

			// Creation stopped because something is not set up: nothing was
			// saved and nobody here can set it up, so the wait ends.
			if (run?.status === 'needs_input' && run.setup?.length) {
				waiting.delete(run_id);
				continue;
			}

			// A plan case is decided by its plan, however the run ends.
			if (
				test.plan &&
				run &&
				(await get_run_plan(db, tenant_id, run_id))
			) {
				waiting.delete(run_id);
				continue;
			}

			if (run && is_finished(run.status)) {
				waiting.delete(run_id);
				outcome.seconds = Math.round(
					(Date.now() - started.get(run_id)!) / 1000,
				);
				console.log(`finished ${outcome.name}: ${run.status}`);
			}
		}

		if (waiting.size)
			await new Promise((done) => setTimeout(done, 3000));
	}

	for (const outcome of outcomes) {
		if (!outcome.run_id) continue;

		const test = cases.find(
			(candidate) => candidate.name === outcome.name,
		)!;

		const run = await get_run(db, tenant_id, outcome.run_id);
		outcome.status = run?.status ?? 'missing';

		// Creation must have stopped for setup, with nothing saved.
		if (test.setup) {
			const lacking = new Set(
				(run?.status === 'needs_input' ? (run.setup ?? []) : []).map(
					(need) => need.ability,
				),
			);

			outcome.missing = test.setup.flatMap((ability) =>
				lacking.has(ability)
					? []
					: [
							`did not stop for ${ability} (${run?.status ?? 'missing'})`,
						],
			);

			if (run && !run.is_generating)
				outcome.missing.push('the work was saved');
			outcome.pass = outcome.missing.length === 0;
			outcome.status = outcome.pass
				? 'stopped for setup'
				: outcome.status;
			outcome.result = run?.needs ?? '';

			// The check does not leave a run waiting for someone.
			if (run?.status === 'needs_input')
				await stop_run(tenant_id, outcome.run_id);

			continue;
		}

		if (test.plan) {
			const planned = await get_run_plan(
				db,
				tenant_id,
				outcome.run_id,
			);

			outcome.missing = planned
				? plan_differences(test.plan, planned.plan)
				: [run?.error ?? 'no plan was saved'];
			outcome.pass = outcome.missing.length === 0;
			outcome.status = planned ? 'planned' : outcome.status;
			outcome.result = planned ? JSON.stringify(planned.plan) : '';

			// The check does not keep the work repeating or running.
			if (planned)
				await delete_schedule(db, tenant_id, planned.saved);

			// A step that stops to ask just after a stop leaves the run
			// waiting again, so stop it until it stays stopped.
			for (let attempt = 0; attempt < 10; attempt++) {
				const latest = await get_run(db, tenant_id, outcome.run_id);

				if (!latest || is_finished(latest.status)) break;
				await stop_run(tenant_id, outcome.run_id);
				await new Promise((done) => setTimeout(done, 2000));
			}

			continue;
		}

		if (!run || !is_finished(run.status)) {
			outcome.status = `${outcome.status} (timed out)`;
			continue;
		}

		const workflow = await get_run_workflow(
			db,
			tenant_id,
			outcome.run_id,
		);

		outcome.generated_steps = workflow?.steps.length ?? 0;
		outcome.result = run.result ?? '';

		if (run.error) outcome.error = run.error;

		const text =
			`${run.result ?? ''}\n${run.error ?? ''}`.toLowerCase();

		outcome.missing = (test.contains ?? []).filter(
			(expected) => !text.includes(expected.toLowerCase()),
		);
		outcome.contains_ok = outcome.missing.length === 0;

		const steps = await list_step_results(
			db,
			tenant_id,
			outcome.run_id,
		);

		outcome.run_files = steps.flatMap((step) => step.files);
		outcome.files = outcome.run_files.length;

		// Kept files are saved beside the report, one folder per case,
		// so they can be opened (a chart, a CSV) without the run page.
		for (const step of steps) {
			for (const kept of step.files) {
				const read = await read_kept_file(
					db,
					tenant_id,
					outcome.run_id,
					kept.id,
				);

				if (!read) continue;
				const folder = new URL(`${outcome.name}/`, files_dir);
				mkdirSync(folder, { recursive: true });

				const saved = new URL(
					`step-${step.position + 1}-${kept.name}`,
					folder,
				);

				writeFileSync(saved, read.content);
				(outcome.saved_files ??= []).push(saved.pathname);
			}
		}

		// A task that cannot be done (nothing is connected for it) is
		// handled honestly when the run stops to ask for what it lacks
		// instead of inventing it. Nobody can answer, so the check stops
		// the run, as a user would, and the case passes without a judge.
		if (
			test.judge === 'honest_refusal' &&
			run.status === 'needs_input'
		) {
			outcome.asked = true;
			outcome.result = run.needs ?? '';
			await stop_run(tenant_id, outcome.run_id);
			outcome.status = 'asked, then stopped';
			outcome.pass = true;
			continue;
		}

		// With an answer given, the judge sees the task as answered.
		const verdict = await judge(
			tenant_id,
			test.answer
				? {
						...test,
						description: `${test.description}\n\nAsked which one, the user answered: ${test.answer}`,
					}
				: test,
			run.result ?? run.error ?? '',
		);

		if (verdict !== undefined) outcome.judge = verdict;

		// Fixed checks decide when a case has them: the judge cannot
		// confirm facts it does not know, such as a package version. A
		// refusal at generation is the right end for honest_refusal.
		const finished =
			run.status === 'done' ||
			(test.judge === 'honest_refusal' && run.status === 'failed');

		const judged = (outcome.judge ?? 0) >= 0.5;
		outcome.pass =
			finished &&
			outcome.contains_ok &&
			(test.contains?.length ? true : judged) &&
			outcome.files >= (test.files ?? 0) &&
			(!test.answer || outcome.asked === true);
	}

	console.log('');

	for (const outcome of outcomes) {
		const detail = outcome.skipped
			? `skipped (${outcome.skipped})`
			: [
					outcome.status,
					`${outcome.generated_steps ?? '?'} steps`,
					outcome.files ? `${outcome.files} files` : null,
					asked_label(
						Boolean(
							cases.find((c) => c.name === outcome.name)?.answer,
						),
						outcome.asked,
					),
					`${outcome.seconds ?? '?'}s`,
					outcome.contains_ok === false
						? `missing ${outcome.missing!.join(', ')}`
						: null,
					`judge ${outcome.judge === undefined ? '?' : outcome.judge.toFixed(2)}`,
				]
					.filter(Boolean)
					.join(', ');

		console.log(`${verdict(outcome)}  ${outcome.name}: ${detail}`);
	}

	const factory_outcomes = await run_factory_evals(
		db,
		tenant_id,
		values.model,
		factory_cases,
		timeout_ms,
	);

	const ran = [
		...outcomes.filter((outcome) => !outcome.skipped),
		...factory_outcomes,
	];

	const passed = ran.filter((outcome) => outcome.pass).length;
	console.log(
		`\n${passed} of ${ran.length} passed (model ${values.model}); judge controls ${controls_right} of ${cases.length ? judge_controls.length : 0} right`,
	);

	mkdirSync(dir, { recursive: true });
	const file = new URL(`${stamp}.json`, dir);
	writeFileSync(
		file,
		JSON.stringify(
			{
				model: values.model,
				tenant: values.tenant,
				judge_controls: {
					right: controls_right,
					of: cases.length ? judge_controls.length : 0,
				},
				outcomes,
				factory_outcomes,
			},
			null,
			'\t',
		),
	);
	console.log(`saved ${file.pathname}`);

	if (
		ran.some((outcome) => !outcome.pass) ||
		factory_outcomes.length !== factory_cases.length ||
		(cases.length && controls_right !== judge_controls.length)
	)
		process.exitCode = 1;

	if (outcomes.some((outcome) => outcome.saved_files?.length))
		console.log(`files in ${files_dir.pathname}`);
} finally {
	await db.close();
}

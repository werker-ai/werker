import {
	connect_database,
	get_agent,
	get_instance_settings,
	get_sandbox_images,
	queue_run,
	record_script_run,
	resolve_workspace,
} from '@werkerai/core';
import type { SandboxImage } from '@werkerai/domain';
import { mkdirSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import {
	factory_image_case,
	image_cases,
	type ImageCase,
} from './images/cases.ts';
import {
	images_with,
	rerun_problems,
	run_problems,
	type RunEvidence,
} from './images/checks.ts';
import {
	run_factory_image_case,
	type FactoryImageOutcome,
} from './images/factory.ts';
import {
	run_evidence,
	script,
	stop_unfinished,
	wait_for_runs,
	type Place,
	type Saved,
} from './images/runs.ts';

// Sandbox image check: for work that depends on what is installed,
// does the plan pick a listed image that a probe found to have it,
// does the sandbox start from that image, and does the saved agent,
// workflow or factory member keep it on later runs. A worker must be
// running, with a sandbox provider and the images probed (Admin →
// Sandboxes).
const { values } = parseArgs({
	options: {
		workspace: { type: 'string', default: 'workspace-a' },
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

const wanted = (name: string) =>
	!values.only || name.includes(values.only);

type Outcome = {
	name: string;
	pass: boolean;
	skipped?: string;
	run_id?: string;
	first?: RunEvidence;
	/** What the plan was saved as, which the second run runs. */
	saved?: 'agent' | 'workflow';
	saved_as?: Saved;
	/**
	 * The plan reused an agent saved before this run. Running that
	 * agent again runs its own earlier task on its own image, so
	 * there is no second run to check this plan with.
	 */
	reused?: string;
	rerun_id?: string;
	again?: RunEvidence;
	problems: string[];
};

/** Queues a run and records that this script started it. */
async function start(
	{ db, workspace_id }: Place,
	input: { describe: string } | Saved,
) {
	const run_id = await queue_run(db, workspace_id, {
		model_id: values.model,
		...input,
	});

	await record_script_run(
		db,
		workspace_id,
		script,
		'run.queued',
		run_id,
		{ model_id: values.model },
	);

	return run_id;
}

/** Runs each case from its description and checks what its run showed. */
async function first_runs(
	place: Place,
	cases: readonly ImageCase[],
	images: readonly SandboxImage[],
	default_image: string,
) {
	const outcomes: Outcome[] = [];

	for (const test of cases) {
		if (test.uses && !images_with(images, test.uses).length) {
			outcomes.push({
				name: test.name,
				pass: false,
				skipped: `no listed image has ${test.uses}`,
				problems: [],
			});
			continue;
		}

		const run_id = await start(place, { describe: test.description });

		console.log(`queued ${test.name}: ${run_id}`);
		outcomes.push({
			name: test.name,
			pass: false,
			run_id,
			problems: [],
		});
	}

	await wait_for_runs(
		place,
		outcomes.flatMap((outcome) => outcome.run_id ?? []),
		Date.now() + timeout_ms,
	);

	for (const outcome of outcomes) {
		const test = cases.find((item) => item.name === outcome.name);

		if (!outcome.run_id || !test) continue;
		await stop_unfinished(place, outcome.run_id);

		const { saved, ...evidence } = await run_evidence(
			place,
			outcome.run_id,
		);

		outcome.first = evidence;
		outcome.problems = run_problems(
			test,
			evidence,
			images,
			default_image,
		);

		if (saved) {
			outcome.saved_as = saved;
			outcome.saved = 'agent_id' in saved ? 'agent' : 'workflow';

			const reused = await reused_agent(place, saved, outcome.run_id);

			if (reused) outcome.reused = reused;
		}
	}

	return outcomes;
}

/**
 * The name of the saved agent a plan reused: one that has runs other
 * than this one. Undefined for a workflow, which a plan always
 * creates, and for an agent this run created.
 */
async function reused_agent(
	{ db, workspace_id }: Place,
	saved: Saved,
	run_id: string,
) {
	if (!('agent_id' in saved)) return undefined;

	const agent = await get_agent(db, workspace_id, saved.agent_id);

	return agent?.runs.some((run) => run.id !== run_id)
		? agent.name
		: undefined;
}

/**
 * Runs the saved agent or workflow of each case that passed a second
 * time, with no planning: its sandbox must start from the image the
 * first run's plan picked.
 */
async function second_runs(
	place: Place,
	outcomes: readonly Outcome[],
	default_image: string,
) {
	const again = outcomes.flatMap((outcome) =>
		outcome.saved_as &&
		outcome.first &&
		!outcome.reused &&
		!outcome.problems.length
			? [
					{
						outcome,
						saved_as: outcome.saved_as,
						first: outcome.first,
						rerun_id: '',
					},
				]
			: [],
	);

	for (const item of again) {
		item.rerun_id = await start(place, item.saved_as);
		item.outcome.rerun_id = item.rerun_id;
		console.log(
			`queued ${item.outcome.name} again as its saved ${item.outcome.saved}: ${item.rerun_id}`,
		);
	}

	await wait_for_runs(
		place,
		again.map((item) => item.rerun_id),
		Date.now() + timeout_ms,
	);

	for (const { outcome, first, rerun_id } of again) {
		await stop_unfinished(place, rerun_id);

		const { saved: _saved, ...evidence } = await run_evidence(
			place,
			rerun_id,
		);

		outcome.again = evidence;
		outcome.problems = rerun_problems(
			first,
			evidence,
			default_image,
		).map((problem) => `second run: ${problem}`);
	}
}

/**
 * The listed images once no probe is due: after a change of provider
 * or key every image is probed again, and a plan made meanwhile is
 * offered only those already probed. Gives up after five minutes and
 * returns them as they are.
 */
async function probed_images(db: Place['db']) {
	const deadline = Date.now() + 5 * 60_000;

	for (;;) {
		const images = await get_sandbox_images(db);
		const due = images.filter((image) => image.probing);

		if (!due.length || Date.now() > deadline) return images;
		console.log(
			`waiting for probes of ${due.map((image) => image.image).join(', ')}`,
		);
		await new Promise((done) => setTimeout(done, 5000));
	}
}

/** What a case's line says before its problems. */
function detail(outcome: Outcome | FactoryImageOutcome) {
	if ('analyst' in outcome && outcome.analyst)
		return [
			`${outcome.analyst.name} on ${outcome.analyst.sandbox_image ?? 'the default'}`,
			`turn on ${outcome.started_from ?? 'none'}`,
		];

	if ('first' in outcome && outcome.first)
		return [
			`image ${outcome.first.started_from ?? 'none'}`,
			...(outcome.saved ? [`saved as ${outcome.saved}`] : []),
			...(outcome.reused
				? [
						`no second run: it reused the saved agent ${outcome.reused}`,
					]
				: []),
			...(outcome.again
				? [`second run on ${outcome.again.started_from ?? 'none'}`]
				: []),
		];

	return [];
}

/** One line of the report for a case. */
function line(outcome: Outcome | FactoryImageOutcome) {
	if (outcome.skipped)
		return `SKIP  ${outcome.name}: ${outcome.skipped}`;

	return `${outcome.pass ? 'PASS' : 'FAIL'}  ${outcome.name}: ${[
		...detail(outcome),
		...outcome.problems,
	].join('; ')}`;
}

/** What the check found, as it is saved. */
type Report = {
	model: string;
	workspace: string;
	images: readonly SandboxImage[];
	outcomes: readonly Outcome[];
	factory: FactoryImageOutcome | null;
};

/** Saves the report beside the other checks' and returns where. */
function save_report(report: Report) {
	const dir = new URL('../../../../data/evals/', import.meta.url);

	mkdirSync(dir, { recursive: true });

	const file = new URL(
		`images-${new Date().toISOString().replace(/[:.]/g, '-')}.json`,
		dir,
	);

	writeFileSync(file, JSON.stringify(report, null, '\t'));

	return file.pathname;
}

const db = connect_database(process.env.WERKER_DATABASE_URL);

try {
	const workspace_id = await resolve_workspace(db, values.workspace);

	if (!workspace_id)
		throw new Error(`Unknown workspace ${values.workspace}`);

	const place: Place = { db, workspace_id };
	const settings = await get_instance_settings(db);

	if (!settings.sandbox_host)
		throw new Error(
			'No sandbox provider is set up (Admin → Sandboxes).',
		);

	const images = await probed_images(db);

	console.log('Listed images:');

	for (const image of images)
		console.log(
			`- ${image.image}${image.is_default ? ' (default)' : ''}: ${image.contents ?? image.probe_error ?? 'not probed'}`,
		);

	const outcomes = await first_runs(
		place,
		image_cases.filter((test) => wanted(test.name)),
		images,
		settings.sandbox_image,
	);

	await second_runs(place, outcomes, settings.sandbox_image);

	for (const outcome of outcomes)
		outcome.pass = !outcome.skipped && !outcome.problems.length;

	const factory = wanted(factory_image_case.name)
		? await run_factory_image_case(
				place,
				values.model,
				images,
				timeout_ms,
			)
		: null;

	const all = [...outcomes, ...(factory ? [factory] : [])];

	console.log('');

	for (const outcome of all) console.log(line(outcome));

	const ran = all.filter((outcome) => !outcome.skipped);
	const passed = ran.filter((outcome) => outcome.pass).length;

	console.log(
		`\n${passed} of ${ran.length} passed (model ${values.model})`,
	);
	console.log(
		`saved ${save_report({
			model: values.model,
			workspace: values.workspace,
			images,
			outcomes,
			factory,
		})}`,
	);

	if (!ran.length || passed !== ran.length) process.exitCode = 1;
} finally {
	await db.close();
}

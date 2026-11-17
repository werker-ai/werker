import type {
	FactoryMessage,
	get_run,
	list_decisions,
} from '@werkerai/core';
import { setTimeout as sleep } from 'node:timers/promises';
import type { FactoryEvalPhase } from './eval-factory-cases.ts';

type EvalRun = Pick<
	NonNullable<Awaited<ReturnType<typeof get_run>>>,
	| 'id'
	| 'agent_id'
	| 'status'
	| 'resumes'
	| 'needs'
	| 'result'
	| 'error'
>;

type Decision = Pick<
	Awaited<ReturnType<typeof list_decisions>>[number],
	'id' | 'factory_id' | 'thread_id' | 'resumes'
>;

/** Bound to one tenant/thread by the CLI; tests supply recorded state transitions. */
export type FactoryEvalRuntime = {
	thread(): Promise<{ messages: FactoryMessage[] } | undefined>;
	run(id: string): Promise<EvalRun | undefined>;
	decisions(): Promise<Decision[]>;
	answer(
		id: string,
		answer: string,
		resumes: number,
	): Promise<boolean>;
	cancel(id: string): Promise<boolean>;
};

export type FactoryEvalEvidence = {
	name: string;
	pass: boolean;
	error?: string;
	seconds: number;
	expected: string;
	checks: Record<string, boolean>;
	answers: {
		run_id: string;
		resumes: number;
		question: string;
		answer: string;
	}[];
	runs: EvalRun[];
	messages: FactoryMessage[];
};

function run_ids(messages: readonly FactoryMessage[]) {
	return [
		...new Set(
			messages.flatMap((message) =>
				message.run_id ? [message.run_id] : [],
			),
		),
	];
}

/** Observe real runs: neither an initial lead reply nor echoed request text is success. */
export async function evaluate_factory_phase(
	runtime: FactoryEvalRuntime,
	phase: FactoryEvalPhase,
	input: {
		factory_id: string;
		thread_id: string;
		root_run_id: string;
		lead_id: string;
		member_id: string;
		prior_message_ids: readonly string[];
		timeout_ms: number;
		poll_ms?: number;
	},
): Promise<FactoryEvalEvidence> {
	const started = Date.now();
	const prior = new Set(input.prior_message_ids);

	const evidence: FactoryEvalEvidence = {
		name: phase.name,
		pass: false,
		seconds: 0,
		expected: phase.expected,
		checks: {},
		answers: [],
		runs: [],
		messages: [],
	};

	try {
		while (Date.now() - started < input.timeout_ms) {
			const thread = await runtime.thread();

			if (!thread) throw new Error('Factory thread disappeared.');

			evidence.messages = thread.messages.filter(
				(message) => !prior.has(message.id),
			);

			const ids = [
				...new Set([
					input.root_run_id,
					...run_ids(evidence.messages),
				]),
			];

			evidence.runs = await Promise.all(
				ids.map(async (id) => {
					const run = await runtime.run(id);

					if (!run) throw new Error(`Run ${id} disappeared.`);

					return run;
				}),
			);

			const failed = evidence.runs.find(
				(run) =>
					run.status === 'failed' || run.status === 'cancelled',
			);

			if (failed)
				throw new Error(
					`Run ${failed.id} ${failed.status}: ${failed.error ?? 'no error reported'}`,
				);

			const delegations = evidence.messages.filter(
				(message) =>
					message.author === 'agent' &&
					message.author_agent_id === input.lead_id &&
					message.recipient_agent_id === input.member_id &&
					message.run_id !== input.root_run_id,
			);

			if (delegations.length > 1)
				throw new Error('Duplicate specialist delegation.');

			const delegated = delegations[0];

			const specialist_id = phase.delegated
				? delegated?.run_id
				: input.root_run_id;

			const followups = evidence.messages.filter(
				(message) =>
					message.author === 'agent' &&
					message.author_agent_id === input.member_id &&
					message.recipient_agent_id === input.lead_id &&
					message.source_run_id === specialist_id &&
					message.run_id !== specialist_id,
			);

			if (followups.length > 1)
				throw new Error('Duplicate lead follow-up.');

			const final_id = phase.delegated
				? followups[0]?.run_id
				: input.root_run_id;

			for (const run of evidence.runs.filter(
				(item) => item.status === 'needs_input',
			)) {
				if (
					run.id !== specialist_id ||
					run.agent_id !== input.member_id
				)
					throw new Error(
						'The specialist must ask the questions, not the lead.',
					);

				if (run.resumes === undefined)
					throw new Error('Question has no pause generation.');

				if (
					evidence.answers.some(
						(answer) =>
							answer.run_id === run.id &&
							answer.resumes === run.resumes,
					)
				)
					continue;

				const expected = phase.answers[evidence.answers.length];

				if (
					!expected ||
					!run.needs?.toLowerCase().includes(expected.question)
				)
					throw new Error(
						`Unexpected question: ${run.needs ?? '(empty)'}`,
					);

				if (
					phase.answers
						.slice(evidence.answers.length + 1)
						.some((answer) =>
							run.needs?.toLowerCase().includes(answer.question),
						)
				)
					throw new Error(
						'Questions were combined instead of separate pauses.',
					);

				const decision = (await runtime.decisions()).find(
					(item) => item.id === run.id,
				);

				if (
					!decision ||
					decision.factory_id !== input.factory_id ||
					decision.thread_id !== input.thread_id ||
					decision.resumes !== run.resumes
				)
					throw new Error(
						'Paused run is missing or incorrect in the decision inbox.',
					);

				if (
					!(await runtime.answer(
						run.id,
						expected.answer,
						run.resumes,
					))
				)
					throw new Error(
						'Answer was rejected for the observed pause generation.',
					);

				evidence.answers.push({
					run_id: run.id,
					resumes: run.resumes,
					question: run.needs,
					answer: expected.answer,
				});
			}

			const final = evidence.runs.find((run) => run.id === final_id);

			const specialist = evidence.runs.find(
				(run) => run.id === specialist_id,
			);

			const published = evidence.messages.find(
				(message) =>
					message.run_id === final_id &&
					message.author === 'agent' &&
					message.author_agent_id ===
						(phase.delegated ? input.lead_id : input.member_id) &&
					message.recipient_agent_id === null,
			);

			if (final?.status === 'done' && published) {
				evidence.checks = {
					delegation:
						!phase.delegated ||
						Boolean(
							delegated?.run_id &&
							specialist?.agent_id === input.member_id,
						),
					lead_followup:
						!phase.delegated ||
						Boolean(
							final.id !== input.root_run_id &&
							final.agent_id === input.lead_id,
						),
					questions_answered:
						evidence.answers.length === phase.answers.length,
					all_runs_done: evidence.runs.every(
						(run) => run.status === 'done',
					),
					specialist_result:
						specialist?.result?.trim() === phase.expected,
					final_result: final.result?.trim() === phase.expected,
					published_result:
						published.content.trim() === phase.expected,
				};
				evidence.pass = Object.values(evidence.checks).every(Boolean);

				if (!evidence.pass)
					evidence.error = `Failed checks: ${Object.entries(
						evidence.checks,
					)
						.filter(([, pass]) => !pass)
						.map(([name]) => name)
						.join(', ')}`;

				return evidence;
			}

			await sleep(input.poll_ms ?? 1000);
		}

		throw new Error(
			'Timed out waiting for the complete factory result chain.',
		);
	} catch (error) {
		evidence.error =
			error instanceof Error ? error.message : String(error);

		return evidence;
	} finally {
		evidence.seconds = Math.round((Date.now() - started) / 1000);
	}
}

/** Cancelling a specialist can enqueue a lead follow-up: discover and stop that too. */
export async function stop_factory_eval(runtime: FactoryEvalRuntime) {
	for (let attempt = 0; attempt < 5; attempt++) {
		const thread = await runtime.thread();

		if (!thread) return;

		const runs = await Promise.all(
			run_ids(thread.messages).map((id) => runtime.run(id)),
		);

		const active = runs.filter(
			(run) =>
				run &&
				['queued', 'running', 'needs_input'].includes(run.status),
		);

		if (!active.length) return;

		for (const run of active) {
			if (run) await runtime.cancel(run.id);
		}
	}

	throw new Error(
		'Eval cleanup could not confirm that all thread runs stopped.',
	);
}

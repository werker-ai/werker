import type { list_decisions } from '@werkerai/core';
import type { FactoryMessage, FactoryTurn } from '@werkerai/domain';
import { active_run_statuses, status_in } from '@werkerai/domain';
import { setTimeout as sleep } from 'node:timers/promises';
import type { FactoryEvalPhase } from './cases.ts';
import {
	phase_checks,
	type Asked,
	type EvalRun,
	type FactoryEvalEvidence,
	type PhaseInput,
} from './checks.ts';

export type { FactoryEvalEvidence } from './checks.ts';

type Decision = Pick<
	Awaited<ReturnType<typeof list_decisions>>[number],
	'id' | 'factory_id' | 'thread_id' | 'resumes'
>;

type Room = { messages: FactoryMessage[]; turns: FactoryTurn[] };

/** Bound to one workspace/room by the CLI; tests supply recorded state transitions. */
export type FactoryEvalRuntime = {
	thread(): Promise<Room | undefined>;
	run(id: string): Promise<EvalRun | undefined>;
	decisions(): Promise<Decision[]>;
	answer(
		id: string,
		answer: string,
		resumes: number,
	): Promise<boolean>;
	cancel(id: string): Promise<boolean>;
};

/**
 * Reads the room into the evidence: this phase's messages, the turns
 * it set off and their runs. Throws when the room or a run is gone, or
 * a run failed or was cancelled.
 */
async function observe(
	runtime: FactoryEvalRuntime,
	evidence: FactoryEvalEvidence,
	prior: ReadonlySet<string>,
	roots: ReadonlySet<string>,
) {
	const room = await runtime.thread();

	if (!room) throw new Error('Factory room disappeared.');

	evidence.messages = room.messages.filter(
		(message) => !prior.has(message.id),
	);

	// Every turn this phase set off: the user's, those they asked,
	// and the follow-ups, which answer a message from this phase.
	const message_ids = new Set(
		evidence.messages.map((message) => message.id),
	);

	evidence.turns = room.turns.filter(
		(turn) =>
			roots.has(turn.run_id) || message_ids.has(turn.message_id),
	);
	evidence.runs = await Promise.all(
		evidence.turns.map(async (turn) => {
			const run = await runtime.run(turn.run_id);

			if (!run) throw new Error(`Run ${turn.run_id} disappeared.`);

			return run;
		}),
	);

	const failed = evidence.runs.find(
		(run) => run.status === 'failed' || run.status === 'cancelled',
	);

	if (failed)
		throw new Error(
			`Run ${failed.id} ${failed.status}: ${failed.error ?? 'no error reported'}`,
		);
}

/**
 * The one ask the room shows, with its turns. Throws when there are
 * more asks than the phase allows: one, or none.
 */
function lead_ask(
	phase: FactoryEvalPhase,
	evidence: FactoryEvalEvidence,
	lead_id: string | undefined,
): Asked {
	const asks = evidence.messages.filter(
		(message) =>
			message.author === 'agent' &&
			message.recipients.length > 0 &&
			message.run_id !== null &&
			evidence.turns.some(
				(turn) =>
					turn.message_id === message.id &&
					turn.parent_run_id === message.run_id,
			),
	);

	if (asks.length > (phase.asks.length ? 1 : 0))
		throw new Error(
			phase.asks.length
				? 'The lead asked more than once.'
				: 'A member asked others when it should reply itself.',
		);

	const ask = asks[0];

	const asked_turns = ask
		? evidence.turns.filter(
				(turn) =>
					turn.message_id === ask.id &&
					turn.parent_run_id === ask.run_id,
			)
		: [];

	const followup = ask
		? evidence.turns.find(
				(turn) =>
					turn.message_id === ask.id &&
					turn.agent_id === lead_id &&
					turn.parent_run_id === null,
			)
		: undefined;

	return { ask, asked_turns, followup };
}

/**
 * The phase's answer to a paused run's question. Throws when the
 * question is not the next one expected, or holds a later one too.
 */
function expected_answer(
	phase: FactoryEvalPhase,
	evidence: FactoryEvalEvidence,
	run: EvalRun,
) {
	const expected = phase.answers[evidence.answers.length];

	if (
		!expected ||
		!run.needs?.toLowerCase().includes(expected.question)
	)
		throw new Error(`Unexpected question: ${run.needs ?? '(empty)'}`);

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

	return { question: run.needs, answer: expected.answer };
}

/**
 * Answers each paused run once per pause, through the decision inbox,
 * and records the answer. Only the runs in `members_asking` may pause,
 * and never the lead.
 */
async function answer_questions(
	runtime: FactoryEvalRuntime,
	phase: FactoryEvalPhase,
	input: PhaseInput,
	evidence: FactoryEvalEvidence,
	members_asking: readonly string[],
) {
	for (const run of evidence.runs.filter(
		(item) => item.status === 'needs_input',
	)) {
		if (
			!members_asking.includes(run.id) ||
			run.agent_id === input.members.lead
		)
			throw new Error(
				'The specialist must ask the questions, not the lead.',
			);

		if (run.resumes === undefined)
			throw new Error('Question has no pause generation.');

		if (
			evidence.answers.some(
				(answer) =>
					answer.run_id === run.id && answer.resumes === run.resumes,
			)
		)
			continue;

		const { question, answer } = expected_answer(
			phase,
			evidence,
			run,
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

		if (!(await runtime.answer(run.id, answer, run.resumes)))
			throw new Error(
				'Answer was rejected for the observed pause generation.',
			);

		evidence.answers.push({
			run_id: run.id,
			resumes: run.resumes,
			question,
			answer,
		});
	}
}

/**
 * Observe real runs: the right members must take the turns. A lead that
 * prints the answer without asking, or echoed request text, is not
 * success.
 */
export async function evaluate_factory_phase(
	runtime: FactoryEvalRuntime,
	phase: FactoryEvalPhase,
	input: PhaseInput,
): Promise<FactoryEvalEvidence> {
	const started = Date.now();
	const prior = new Set(input.prior_message_ids);
	const roots = new Set(input.root_run_ids);

	const evidence: FactoryEvalEvidence = {
		name: phase.name,
		pass: false,
		seconds: 0,
		expected: phase.expected,
		checks: {},
		answers: [],
		runs: [],
		messages: [],
		turns: [],
	};

	try {
		while (Date.now() - started < input.timeout_ms) {
			await observe(runtime, evidence, prior, roots);

			const asked = lead_ask(phase, evidence, input.members.lead);

			await answer_questions(
				runtime,
				phase,
				input,
				evidence,
				phase.asks.length
					? asked.asked_turns.map((turn) => turn.run_id)
					: [...roots],
			);

			// The lead's follow-up after asking, else the addressed turns.
			const followup_ids = asked.followup
				? [asked.followup.run_id]
				: [];

			const final_ids = phase.asks.length ? followup_ids : [...roots];

			const all_done = evidence.runs.every(
				(run) => run.status === 'done',
			);

			if (phase.asks.length && !asked.ask && all_done)
				throw new Error('The lead replied without asking anyone.');

			if (final_ids.length > 0 && all_done) {
				evidence.checks = phase_checks(
					phase,
					input,
					evidence,
					asked,
					final_ids,
				);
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

/** Stopping a member gives whoever asked it a follow-up: find and stop that too. */
export async function stop_factory_eval(runtime: FactoryEvalRuntime) {
	for (let attempt = 0; attempt < 10; attempt++) {
		const room = await runtime.thread();

		if (!room) return;

		const active = room.turns.filter((turn) =>
			status_in(active_run_statuses, turn.status),
		);

		if (!active.length) return;

		for (const turn of active) await runtime.cancel(turn.run_id);
	}

	throw new Error(
		'Eval cleanup could not confirm that all room turns stopped.',
	);
}

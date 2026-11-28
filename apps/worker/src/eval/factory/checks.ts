import type { get_run } from '@werkerai/core';
import type { FactoryMessage, FactoryTurn } from '@werkerai/domain';
import type { FactoryEvalMember, FactoryEvalPhase } from './cases.ts';

/**
 * What a factory eval phase observed, and the checks a finished phase
 * must pass. `evaluate_factory_phase` (runner.ts) fills
 * the evidence in.
 */

export type EvalRun = Pick<
	NonNullable<Awaited<ReturnType<typeof get_run>>>,
	| 'id'
	| 'agent_id'
	| 'status'
	| 'resumes'
	| 'needs'
	| 'result'
	| 'error'
>;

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
	turns: FactoryTurn[];
};

const same = (a: readonly string[], b: readonly string[]) =>
	a.length === b.length && a.every((item) => b.includes(item));

export type PhaseInput = {
	factory_id: string;
	thread_id: string;
	/** The turns the user's message queued. */
	root_run_ids: readonly string[];
	/** Agent IDs by the names the cases use. */
	members: Readonly<Partial<Record<FactoryEvalMember, string>>>;
	prior_message_ids: readonly string[];
	timeout_ms: number;
	poll_ms?: number;
};

/** What the lead asked of the room, and who answers it. */
export type Asked = {
	ask: FactoryMessage | undefined;
	/** The turns the ask gave the members it names. */
	asked_turns: FactoryTurn[];
	/** The lead's turn once they have all replied. */
	followup: FactoryTurn | undefined;
};

/**
 * Whether a turn replied as the phase expects of its member. A turn's
 * result must also be what the room shows from it.
 */
function replied(
	phase: FactoryEvalPhase,
	input: PhaseInput,
	evidence: FactoryEvalEvidence,
	ask: FactoryMessage | undefined,
	run_id: string,
) {
	const run = evidence.runs.find((item) => item.id === run_id);

	const key = (['lead', 'first', 'second'] as const).find(
		(member) => input.members[member] === (run?.agent_id ?? null),
	);

	if (!run || !key) return false;

	const reply =
		(key !== 'lead' ? phase.replies?.[key] : undefined) ??
		phase.expected;

	return (
		run.status === 'done' &&
		run.result?.trim() === reply &&
		evidence.messages.some(
			(message) =>
				message.run_id === run_id &&
				message.id !== ask?.id &&
				message.content.trim() === reply,
		)
	);
}

/**
 * Whether each member that should only read along was given the
 * user's message to read, and posted nothing.
 */
function listeners_quiet(
	phase: FactoryEvalPhase,
	input: PhaseInput,
	evidence: FactoryEvalEvidence,
) {
	return (phase.quiet ?? []).every((key) =>
		evidence.turns.some(
			(turn) =>
				turn.listening &&
				turn.agent_id === input.members[key] &&
				evidence.runs.find((run) => run.id === turn.run_id)
					?.status === 'done' &&
				!evidence.messages.some(
					(message) => message.run_id === turn.run_id,
				),
		),
	);
}

/** The checks of a finished phase, each true when it holds. */
export function phase_checks(
	phase: FactoryEvalPhase,
	input: PhaseInput,
	evidence: FactoryEvalEvidence,
	{ ask, asked_turns, followup }: Asked,
	final_ids: readonly string[],
) {
	const roots = new Set(input.root_run_ids);

	const asked_ids = phase.asks.flatMap((key) => {
		const id = input.members[key];

		return id ? [id] : [];
	});

	return {
		asked:
			!phase.asks.length ||
			Boolean(
				ask &&
				roots.has(ask.run_id ?? '') &&
				same(ask.recipients, asked_ids) &&
				same(
					asked_turns.map((turn) => turn.agent_id),
					asked_ids,
				),
			),
		lead_followup:
			!phase.asks.length ||
			Boolean(followup && !roots.has(followup.run_id)),
		questions_answered:
			evidence.answers.length === phase.answers.length,
		listeners_quiet: listeners_quiet(phase, input, evidence),
		all_runs_done: evidence.runs.every(
			(run) => run.status === 'done',
		),
		specialist_replies: asked_turns.every((turn) =>
			replied(phase, input, evidence, ask, turn.run_id),
		),
		final_replies: final_ids.every((id) => {
			if (!phase.asks.length)
				return replied(phase, input, evidence, ask, id);

			return (
				evidence.runs.find((run) => run.id === id)?.result?.trim() ===
					phase.expected &&
				evidence.messages.some(
					(message) =>
						message.run_id === id &&
						message.recipients.length === 0 &&
						message.content.trim() === phase.expected,
				)
			);
		}),
	};
}

import type {
	FactoryMessage,
	FactoryTurn,
	get_run,
	list_decisions,
} from '@werkerai/core';
import { setTimeout as sleep } from 'node:timers/promises';
import type {
	FactoryEvalMember,
	FactoryEvalPhase,
} from './eval-factory-cases.ts';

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

type Room = { messages: FactoryMessage[]; turns: FactoryTurn[] };

/** Bound to one tenant/room by the CLI; tests supply recorded state transitions. */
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

/**
 * Observe real runs: the right members must take the turns. A lead that
 * prints the answer without asking, or echoed request text, is not
 * success.
 */
export async function evaluate_factory_phase(
	runtime: FactoryEvalRuntime,
	phase: FactoryEvalPhase,
	input: {
		factory_id: string;
		thread_id: string;
		/** The turns the user's message queued. */
		root_run_ids: readonly string[];
		/** Agent IDs by the names the cases use. */
		members: Readonly<Partial<Record<FactoryEvalMember, string>>>;
		prior_message_ids: readonly string[];
		timeout_ms: number;
		poll_ms?: number;
	},
): Promise<FactoryEvalEvidence> {
	const started = Date.now();
	const prior = new Set(input.prior_message_ids);
	const roots = new Set(input.root_run_ids);
	const lead_id = input.members.lead;

	const asked_ids = phase.asks.flatMap((key) => {
		const id = input.members[key];

		return id ? [id] : [];
	});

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

					if (!run)
						throw new Error(`Run ${turn.run_id} disappeared.`);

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

			const run_of = (id: string | undefined) =>
				evidence.runs.find((run) => run.id === id);

			// What the lead asked of the room, and who answers it.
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

			const members_asking = phase.asks.length
				? asked_turns.map((turn) => turn.run_id)
				: [...roots];

			for (const run of evidence.runs.filter(
				(item) => item.status === 'needs_input',
			)) {
				if (
					!members_asking.includes(run.id) ||
					run.agent_id === lead_id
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

			const reply_of = (member: FactoryEvalMember) =>
				(member !== 'lead' ? phase.replies?.[member] : undefined) ??
				phase.expected;

			const key_of = (agent_id: string | null) =>
				(['lead', 'first', 'second'] as const).find(
					(key) => input.members[key] === agent_id,
				);

			// A turn's result must also be what the room shows from it.
			const replied = (run_id: string) => {
				const run = run_of(run_id);
				const key = key_of(run?.agent_id ?? null);

				return Boolean(
					run &&
					key &&
					run.status === 'done' &&
					run.result?.trim() === reply_of(key) &&
					evidence.messages.some(
						(message) =>
							message.run_id === run_id &&
							message.id !== ask?.id &&
							message.content.trim() === reply_of(key),
					),
				);
			};

			// The lead's follow-up after asking, else the addressed turns.
			const followup_ids = followup ? [followup.run_id] : [];
			const final_ids = phase.asks.length ? followup_ids : [...roots];

			const all_done = evidence.runs.every(
				(run) => run.status === 'done',
			);

			if (phase.asks.length && !ask && all_done)
				throw new Error('The lead replied without asking anyone.');

			const finished = final_ids.length > 0 && all_done;

			if (finished) {
				evidence.checks = {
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
					// Each must have been given the user's message to read, and
					// posted nothing.
					listeners_quiet: (phase.quiet ?? []).every((key) =>
						evidence.turns.some(
							(turn) =>
								turn.listening &&
								turn.agent_id === input.members[key] &&
								run_of(turn.run_id)?.status === 'done' &&
								!evidence.messages.some(
									(message) => message.run_id === turn.run_id,
								),
						),
					),
					all_runs_done: evidence.runs.every(
						(run) => run.status === 'done',
					),
					specialist_replies: asked_turns.every((turn) =>
						replied(turn.run_id),
					),
					final_replies: final_ids.every((id) => {
						const run = run_of(id);

						if (!phase.asks.length) return replied(id);

						return (
							run?.result?.trim() === phase.expected &&
							evidence.messages.some(
								(message) =>
									message.run_id === id &&
									message.recipients.length === 0 &&
									message.content.trim() === phase.expected,
							)
						);
					}),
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

/** Stopping a member gives whoever asked it a follow-up: find and stop that too. */
export async function stop_factory_eval(runtime: FactoryEvalRuntime) {
	for (let attempt = 0; attempt < 10; attempt++) {
		const room = await runtime.thread();

		if (!room) return;

		const active = room.turns.filter((turn) =>
			['queued', 'running', 'needs_input'].includes(turn.status),
		);

		if (!active.length) return;

		for (const turn of active) await runtime.cancel(turn.run_id);
	}

	throw new Error(
		'Eval cleanup could not confirm that all room turns stopped.',
	);
}

import {
	answer_run,
	cancel_run,
	create_factory,
	create_factory_thread,
	get_factory,
	get_factory_thread,
	get_run,
	list_decisions,
	record_script_run,
	run_model_connection,
	send_factory_message,
	set_factory_settings,
	update_factory_member,
	type Database,
} from '@werkerai/core';
import { randomUUID } from 'node:crypto';
import type { FactoryEvalCase } from './cases.ts';
import {
	evaluate_factory_phase,
	stop_factory_eval,
	type FactoryEvalEvidence,
	type FactoryEvalRuntime,
} from './runner.ts';

export type FactoryEvalOutcome = {
	name: string;
	pass: boolean;
	factory_id?: string;
	thread_id?: string;
	error?: string;
	cleanup_error?: string;
	phases: FactoryEvalEvidence[];
};

/** The eval factory's agents, written out as a starter's are. */
const eval_agents = {
	lead: {
		name: 'Factory lead',
		instructions:
			'Coordinate the work, clarify the request and report progress and results to the user.',
	},
	member: {
		name: 'Unassigned specialist',
		instructions:
			'Carry out the assigned work within your responsibilities and report your results clearly.',
	},
};

/** Factory coverage for eval:generation, through the same public API as the web app. */
export async function run_factory_evals(
	db: Database,
	workspace_id: string,
	model_id: string,
	cases: readonly FactoryEvalCase[],
	timeout_ms: number,
): Promise<FactoryEvalOutcome[]> {
	const outcomes: FactoryEvalOutcome[] = [];

	if (!cases.length) return outcomes;

	await run_model_connection(db, workspace_id, model_id);
	const nonce = randomUUID();

	for (const test of cases) {
		const outcome: FactoryEvalOutcome = {
			name: test.name,
			pass: false,
			phases: [],
		};

		outcomes.push(outcome);
		let runtime: FactoryEvalRuntime | undefined;
		const deadline = Date.now() + timeout_ms;

		try {
			const factory_id = await create_factory(db, workspace_id, {
				name: `Eval ${test.name} ${nonce}`,
				description:
					'Synthetic factory runtime evaluation; retained for inspection.',
				members: [
					{
						agent: eval_agents.lead,
						role: 'lead',
						model_id,
						allowed_tools: [],
						responsibilities:
							'Ask the specialists for requested work with ask_members, then finish your turn so they can reply. Do not solve their tasks or ask the user on their behalf. When their replies come back, finish with exactly the requested result line, without commentary or markdown, and do not ask again.',
					},
					...(test.specialists ?? ['']).map((extra) => ({
						agent: eval_agents.member,
						role: 'member' as const,
						model_id,
						allowed_tools: [],
						responsibilities:
							`Perform the task you are given yourself; do not ask other members. Use finish_step with needs_input for missing information, one question per pause. Retain every previous answer. Use the room messages for recall tasks. Finish with exactly the requested summary, without commentary or markdown. ${extra}`.trim(),
					})),
				],
			});

			outcome.factory_id = factory_id;
			// Members reading along would add turns the other cases do not expect.
			await set_factory_settings(db, workspace_id, factory_id, {
				conversation_prompt: '',
				turn_limit: null,
				listen: test.listen ?? false,
			});
			const factory = await get_factory(db, workspace_id, factory_id);

			const lead = factory?.members.find(
				(member) => member.role === 'lead',
			);

			// The team is not listed in creation order: match each
			// specialist to the responsibilities it was created with.
			const created =
				factory?.members.filter(
					(member) => member.role === 'member',
				) ?? [];

			// Specialists created alike are matched once each.
			const unmatched = [...created];

			const specialists = (test.specialists ?? ['']).flatMap(
				(extra) => {
					const index = unmatched.findIndex((item) =>
						item.responsibilities.endsWith(extra),
					);

					return index < 0 ? [] : unmatched.splice(index, 1);
				},
			);

			// Specialists are told apart by name in the room.
			for (const [index, member] of specialists.entries())
				await update_factory_member(
					db,
					workspace_id,
					factory_id,
					member.id,
					{
						responsibilities: member.responsibilities,
						model_id: member.model_id,
						allowed_tools: member.allowed_tools,
						agent: {
							name: `Specialist ${index === 0 ? 'A' : 'B'}`,
							instructions: member.instructions,
						},
					},
				);

			const members = {
				lead: lead?.agent_id,
				first: specialists[0]?.agent_id,
				second: specialists[1]?.agent_id,
			};

			const thread_id = await create_factory_thread(
				db,
				workspace_id,
				factory_id,
				{ subject: test.name },
			);

			if (!lead || !specialists.length || !thread_id)
				throw new Error('Could not create the eval factory/thread.');

			outcome.thread_id = thread_id;
			runtime = {
				thread: () =>
					get_factory_thread(db, workspace_id, factory_id, thread_id),
				run: (id) => get_run(db, workspace_id, id),
				decisions: () => list_decisions(db, workspace_id),
				// What this script does to runs is in the audit log.
				answer: async (id, answer, resumes) => {
					const answered = await answer_run(
						db,
						workspace_id,
						id,
						answer,
						resumes,
					);

					if (answered)
						await record_script_run(
							db,
							workspace_id,
							'eval:factory',
							'run.answered',
							id,
						);

					return answered;
				},
				cancel: async (id) => {
					const cancelled = await cancel_run(db, workspace_id, id);

					if (cancelled)
						await record_script_run(
							db,
							workspace_id,
							'eval:factory',
							'run.cancelled',
							id,
						);

					return cancelled;
				},
			};
			console.log(
				`running ${test.name}: factory ${factory_id}, thread ${thread_id}`,
			);

			for (const phase of test.phases) {
				const before = await runtime.thread();

				const request = await send_factory_message(
					db,
					workspace_id,
					factory_id,
					thread_id,
					{
						content: phase.prompt,
						recipient_agent_ids: phase.recipients.flatMap((key) => {
							const id = members[key];

							return id ? [id] : [];
						}),
						idempotency_key: `eval:${nonce}:${test.name}:${phase.name}`,
					},
				);

				const evidence = await evaluate_factory_phase(
					runtime,
					phase,
					{
						factory_id,
						thread_id,
						root_run_ids: request.run_ids,
						members,
						prior_message_ids:
							before?.messages.map((message) => message.id) ?? [],
						timeout_ms: deadline - Date.now(),
					},
				);

				outcome.phases.push(evidence);

				if (!evidence.pass)
					throw new Error(`${phase.name}: ${evidence.error}`);
			}

			outcome.pass = true;
		} catch (error) {
			outcome.error =
				error instanceof Error ? error.message : String(error);
		} finally {
			if (runtime && !outcome.pass) {
				try {
					await stop_factory_eval(runtime);
				} catch (error) {
					outcome.cleanup_error =
						error instanceof Error ? error.message : String(error);
				}
			}
		}

		console.log(
			`${outcome.pass ? 'PASS' : 'FAIL'} ${test.name}${outcome.error ? `: ${outcome.error}` : ''}`,
		);

		if (outcome.cleanup_error) {
			console.error(`Cleanup failed: ${outcome.cleanup_error}`);
			break;
		}
	}

	return outcomes;
}

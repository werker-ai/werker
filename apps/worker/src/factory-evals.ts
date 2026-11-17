import {
	answer_run,
	cancel_run,
	create_factory,
	create_factory_thread,
	get_factory,
	get_factory_thread,
	get_run,
	list_decisions,
	run_model_connection,
	send_factory_message,
	type Database,
} from '@werkerai/core';
import { randomUUID } from 'node:crypto';
import type { FactoryEvalCase } from './eval-factory-cases.ts';
import {
	evaluate_factory_phase,
	stop_factory_eval,
	type FactoryEvalEvidence,
	type FactoryEvalRuntime,
} from './eval-factory-runner.ts';

export type FactoryEvalOutcome = {
	name: string;
	pass: boolean;
	factory_id?: string;
	thread_id?: string;
	error?: string;
	cleanup_error?: string;
	phases: FactoryEvalEvidence[];
};

/** Factory coverage for eval:generation, through the same public API as the web app. */
export async function run_factory_evals(
	db: Database,
	tenant_id: string,
	model_id: string,
	cases: readonly FactoryEvalCase[],
	timeout_ms: number,
): Promise<FactoryEvalOutcome[]> {
	const outcomes: FactoryEvalOutcome[] = [];

	if (!cases.length) return outcomes;

	await run_model_connection(db, tenant_id, model_id);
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
			const factory_id = await create_factory(db, tenant_id, {
				name: `Eval ${test.name} ${nonce}`,
				description:
					'Synthetic factory runtime evaluation; retained for inspection.',
				members: [
					{
						agent_id: 'preset:lead',
						role: 'lead',
						model_id,
						allowed_tools: [],
						responsibilities:
							'Delegate requested work to the specialist using delegate_work, then finish your initial turn so it can run. Do not solve delegated tasks or ask the user on behalf of the specialist. When its result comes back, finish with exactly the requested result line, without commentary or markdown. Do not delegate again on a follow-up.',
					},
					{
						agent_id: 'preset:member',
						role: 'member',
						model_id,
						allowed_tools: [],
						responsibilities:
							'Perform the assigned task. Use finish_step with needs_input for missing information, one question per pause. Retain every previous answer. Use the supplied thread history for recall tasks. Finish with exactly the requested summary, without commentary or markdown.',
					},
				],
			});

			outcome.factory_id = factory_id;
			const factory = await get_factory(db, tenant_id, factory_id);

			const lead = factory?.members.find(
				(member) => member.role === 'lead',
			);

			const specialist = factory?.members.find(
				(member) => member.role === 'member',
			);

			const thread_id = await create_factory_thread(
				db,
				tenant_id,
				factory_id,
				{ subject: test.name },
			);

			if (!lead || !specialist || !thread_id)
				throw new Error('Could not create the eval factory/thread.');

			outcome.thread_id = thread_id;
			runtime = {
				thread: () =>
					get_factory_thread(db, tenant_id, factory_id, thread_id),
				run: (id) => get_run(db, tenant_id, id),
				decisions: () => list_decisions(db, tenant_id),
				answer: (id, answer, resumes) =>
					answer_run(db, tenant_id, id, answer, resumes),
				cancel: (id) => cancel_run(db, tenant_id, id),
			};
			console.log(
				`running ${test.name}: factory ${factory_id}, thread ${thread_id}`,
			);

			for (const phase of test.phases) {
				const before = await runtime.thread();

				const request = await send_factory_message(
					db,
					tenant_id,
					factory_id,
					thread_id,
					{
						content: phase.prompt,
						recipient_agent_id:
							phase.recipient === 'lead'
								? lead.agent_id
								: specialist.agent_id,
						idempotency_key: `eval:${nonce}:${test.name}:${phase.name}`,
					},
				);

				const evidence = await evaluate_factory_phase(
					runtime,
					phase,
					{
						factory_id,
						thread_id,
						root_run_id: request.run_id,
						lead_id: lead.agent_id,
						member_id: specialist.agent_id,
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

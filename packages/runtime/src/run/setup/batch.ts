import { load_run_workflow, queue_batch } from '@werkerai/db';
import { batch_limits, job_instructions } from '@werkerai/rules';
import type { BatchQueue } from '../../workflow/types.ts';
import type { RunScope } from '../scope.ts';

/**
 * Queues a for_each step's jobs: each is a run of that step alone,
 * given its item, with the brief the work was shaped with.
 */
export const run_batch =
	({ db, workspace_id, run_id }: RunScope): BatchQueue =>
	async (position, step, items) => {
		const brief =
			(await load_run_workflow(db, workspace_id, run_id))?.brief ??
			null;

		return queue_batch(db, workspace_id, run_id, {
			position,
			concurrency: step.for_each ?? batch_limits.concurrency.default,
			jobs: items.map((item) => ({
				key: item.key,
				label: item.label,
				workflow: {
					steps: [
						{
							name: step.name,
							instructions: job_instructions(step.instructions, item),
							...(step.agent && { agent: step.agent }),
						},
					],
					...(brief && { brief }),
				},
			})),
		});
	};

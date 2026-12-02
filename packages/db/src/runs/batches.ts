import type { BatchJob, WorkflowInput } from '@werkerai/domain';
import type { Db } from '../client/client.ts';

/** One job to queue: its item and the run it gets. */
export type QueuedJob = {
	key: string;
	label: string;
	/** The job's run: the for_each step alone, given its item. */
	workflow: WorkflowInput;
};

/**
 * Queues the jobs of a run's for_each step at `position`, each as a
 * run of the same saved workflow, model and project. An item whose key
 * the workflow has run before gets no job, so a step that is replayed,
 * or tomorrow's run listing it again, adds none. Returns how many jobs
 * the batch has and how many items were skipped as run before.
 */
export function queue_batch(
	db: Db,
	workspace_id: string,
	parent_run_id: string,
	batch: { position: number; concurrency: number; jobs: QueuedJob[] },
) {
	return db.with_workspace(workspace_id, async (client) => {
		const parent = await client.query<{ workflow_id: string | null }>(
			'SELECT workflow_id FROM runs WHERE id = $1',
			[parent_run_id],
		);

		const workflow_id = parent.rows[0]?.workflow_id;

		if (!workflow_id)
			throw new TypeError(
				'A step that runs once per item needs a saved workflow.',
			);

		// Two runs of one workflow listing the same item queue it once.
		await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [
			`werker.batch:${workflow_id}`,
		]);

		// A replayed step finds the batch it made.
		await client.query(
			`INSERT INTO run_batches (workspace_id, parent_run_id, position, concurrency)
			 VALUES ($1, $2, $3, $4) ON CONFLICT (parent_run_id, position) DO NOTHING`,
			[
				workspace_id,
				parent_run_id,
				batch.position,
				batch.concurrency,
			],
		);

		const { rows } = await client.query<{ id: string }>(
			'SELECT id FROM run_batches WHERE parent_run_id = $1 AND position = $2',
			[parent_run_id, batch.position],
		);

		const batch_id = rows[0]!.id;

		for (const job of batch.jobs) {
			const seen = await client.query(
				'SELECT 1 FROM item_runs WHERE workflow_id = $1 AND item_key = $2',
				[workflow_id, job.key],
			);

			if (seen.rowCount) continue;

			const run = await client.query<{ id: string }>(
				`INSERT INTO runs (workspace_id, connection_id, model_id, instructions,
				                   workflow, workflow_id, time_zone, project_id)
				 SELECT workspace_id, connection_id, model_id, $2, $3, workflow_id,
				        time_zone, project_id
				 FROM runs WHERE id = $1 RETURNING id`,
				[parent_run_id, job.label, job.workflow],
			);

			await client.query(
				`INSERT INTO item_runs (run_id, workspace_id, batch_id, workflow_id, item_key, label)
				 VALUES ($1, $2, $3, $4, $5, $6)`,
				[
					run.rows[0]!.id,
					workspace_id,
					batch_id,
					workflow_id,
					job.key,
					job.label,
				],
			);
		}

		const { rows: counted } = await client.query<{ jobs: number }>(
			'SELECT count(*)::int AS jobs FROM item_runs WHERE batch_id = $1',
			[batch_id],
		);

		const jobs = counted[0]!.jobs;

		return { jobs, skipped: batch.jobs.length - jobs };
	});
}

/** The jobs a run queued, oldest first; empty when it queued none. */
export function list_batch(
	db: Db,
	workspace_id: string,
	parent_run_id: string,
) {
	return db.with_workspace(workspace_id, async (client) => {
		const { rows } = await client.query<BatchJob>(
			`SELECT i.run_id, i.item_key AS key, i.label, r.status,
			        coalesce(r.result, r.error) AS result,
			        r.pause->>'needs' AS needs
			 FROM run_batches b
			 JOIN item_runs i ON i.batch_id = b.id
			 JOIN runs r ON r.id = i.run_id
			 WHERE b.parent_run_id = $1
			 ORDER BY r.queued_at, i.label`,
			[parent_run_id],
		);

		return rows;
	});
}

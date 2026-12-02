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

		// Each item not queued before by this workflow, once, in one
		// statement: a run copied from the parent, and its item row.
		await client.query(
			`WITH jobs AS (
			   SELECT DISTINCT ON (j.value->>'key') j.value->>'key' AS key,
			          j.value->>'label' AS label, j.value->'workflow' AS workflow,
			          j.n
			   FROM jsonb_array_elements($4::jsonb) WITH ORDINALITY AS j(value, n)
			   WHERE NOT EXISTS (
			     SELECT 1 FROM item_runs i
			     WHERE i.workflow_id = $3 AND i.item_key = j.value->>'key'
			   )
			   ORDER BY j.value->>'key', j.n
			 ), fresh AS (
			   SELECT gen_random_uuid() AS run_id, * FROM jobs
			 ), made AS (
			   INSERT INTO runs (id, workspace_id, connection_id, model_id,
			                     instructions, workflow, workflow_id, time_zone,
			                     project_id)
			   SELECT f.run_id, p.workspace_id, p.connection_id, p.model_id,
			          f.label, f.workflow, p.workflow_id, p.time_zone, p.project_id
			   FROM fresh f CROSS JOIN runs p
			   WHERE p.id = $1
			   ORDER BY f.n
			 )
			 INSERT INTO item_runs (run_id, workspace_id, batch_id, workflow_id,
			                        item_key, label)
			 SELECT run_id, $5, $2, $3, key, label FROM fresh`,
			[
				parent_run_id,
				batch_id,
				workflow_id,
				JSON.stringify(
					batch.jobs.map(({ key, label, workflow }) => ({
						key,
						label,
						workflow,
					})),
				),
				workspace_id,
			],
		);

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

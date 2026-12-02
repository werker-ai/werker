import type { Schedule } from '@werkerai/domain';
import type { Db } from './client/client.ts';

/** The saved workflow or agent a schedule runs. */
export type ScheduleTarget =
	| { workflow_id: string; agent_id?: undefined }
	| { agent_id: string; workflow_id?: undefined };

/**
 * The SQL that finds a target's schedule, with the workflow's ID in $1
 * or the agent's in $2: an equality, so the unique index on that column
 * is used.
 */
const target_match = (target: ScheduleTarget) =>
	target.workflow_id === undefined
		? 'agent_id = $2 AND workflow_id IS NOT DISTINCT FROM $1'
		: 'workflow_id = $1 AND agent_id IS NOT DISTINCT FROM $2';

const schedule_columns = `id, model_id, every, minute, hour, weekday,
	time_zone, enabled, next_run_at::text, last_run_at::text,
	last_run_id, last_error`;

/** A saved item's schedule, or null when it has none. */
export function get_schedule(
	db: Db,
	workspace_id: string,
	target: ScheduleTarget,
) {
	return db.with_workspace(workspace_id, async (client) => {
		const { rows } = await client.query<Schedule>(
			`SELECT ${schedule_columns} FROM schedules
			 WHERE ${target_match(target)}`,
			[target.workflow_id ?? null, target.agent_id ?? null],
		);

		return rows[0] ?? null;
	});
}

/**
 * Sets a saved item's schedule, replacing the one it has. A trigger
 * works out its next time. Null when the workflow or agent is not in
 * the workspace.
 */
export function save_schedule(
	db: Db,
	workspace_id: string,
	target: ScheduleTarget,
	schedule: Pick<
		Schedule,
		| 'model_id'
		| 'every'
		| 'minute'
		| 'hour'
		| 'weekday'
		| 'time_zone'
		| 'enabled'
	>,
) {
	return db.with_workspace(workspace_id, async (client) => {
		const found = target.workflow_id
			? await client.query('SELECT 1 FROM workflows WHERE id = $1', [
					target.workflow_id,
				])
			: await client.query('SELECT 1 FROM agents WHERE id = $1', [
					target.agent_id,
				]);

		if (!found.rowCount) return null;

		const values = [
			schedule.model_id,
			schedule.every,
			schedule.minute,
			schedule.hour,
			schedule.weekday,
			schedule.time_zone,
			schedule.enabled,
		];

		const updated = await client.query<Schedule>(
			`UPDATE schedules
			 SET model_id = $3, every = $4, minute = $5, hour = $6,
			     weekday = $7, time_zone = $8, enabled = $9,
			     last_error = NULL, updated_at = now()
			 WHERE ${target_match(target)}
			 RETURNING ${schedule_columns}`,
			[
				target.workflow_id ?? null,
				target.agent_id ?? null,
				...values,
			],
		);

		if (updated.rows[0]) return updated.rows[0];

		const inserted = await client.query<Schedule>(
			`INSERT INTO schedules
			   (workspace_id, workflow_id, agent_id, model_id, every, minute,
			    hour, weekday, time_zone, enabled)
			 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
			 RETURNING ${schedule_columns}`,
			[
				workspace_id,
				target.workflow_id ?? null,
				target.agent_id ?? null,
				...values,
			],
		);

		return inserted.rows[0]!;
	});
}

/** Removes a saved item's schedule; false when it had none. */
export function delete_schedule(
	db: Db,
	workspace_id: string,
	target: ScheduleTarget,
) {
	return db.with_workspace(workspace_id, async (client) => {
		const result = await client.query(
			`DELETE FROM schedules
			 WHERE ${target_match(target)}`,
			[target.workflow_id ?? null, target.agent_id ?? null],
		);

		return result.rowCount === 1;
	});
}

export type DueSchedule = {
	schedule_id: string;
	schedule_workspace_id: string;
	schedule_workflow_id: string | null;
	schedule_agent_id: string | null;
	schedule_model_id: string;
};

/**
 * Claims one schedule that is due, across workspaces, and moves it to its
 * next time in the same statement; null when none is due. Two workers
 * never get the same occurrence.
 */
export async function claim_due_schedule(
	db: Db,
): Promise<DueSchedule | null> {
	const { rows } = await db.query<DueSchedule>(
		'SELECT * FROM claim_due_schedule()',
	);

	return rows[0] ?? null;
}

/** Records the run a schedule queued, or why it could not queue one. */
export function record_schedule_run(
	db: Db,
	workspace_id: string,
	schedule_id: string,
	outcome: { run_id: string } | { error: string },
) {
	return db.with_workspace(workspace_id, (client) =>
		client.query(
			`UPDATE schedules
			 SET last_run_id = coalesce($2, last_run_id), last_error = $3
			 WHERE id = $1`,
			[
				schedule_id,
				'run_id' in outcome ? outcome.run_id : null,
				'error' in outcome ? outcome.error.slice(0, 500) : null,
			],
		),
	);
}

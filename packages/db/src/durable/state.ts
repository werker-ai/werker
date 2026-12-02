import pg from 'pg';
import type { Db } from '../client/client.ts';
import { finished_statuses } from '../statuses.ts';
import { DurableReads } from './reads.ts';
import { DurableWrites } from './writes.ts';

/** A write refused because another claim of the run holds it now. */
export class DurableClaimLost extends Error {}

/**
 * A write whose transaction failed while committing: it may or may not
 * be stored, so it must not be tried again.
 */
export class DurableOutcomeUnknown extends Error {}

/** Postgres error classes and codes that a later try can get past. */
const transient_classes = ['08', '53', '57'];
const transient_codes = new Set(['40001', '40P01']);

/** Node's and pg's messages for a lost or refused connection. */
const transient_messages =
	/Connection terminated|ECONNRESET|ECONNREFUSED|ETIMEDOUT|EPIPE|timeout exceeded when trying to connect/;

/**
 * Whether a database call failed for a reason that passes: a lost or
 * refused connection, a server shutting down or short of resources, a
 * serialization failure or deadlock. Never a write of unknown outcome.
 */
export function is_transient_db_error(error: Error) {
	if (error instanceof DurableOutcomeUnknown) return false;

	if (error instanceof pg.DatabaseError && error.code !== undefined)
		return (
			transient_codes.has(error.code) ||
			transient_classes.includes(error.code.slice(0, 2))
		);

	return transient_messages.test(error.message);
}

/**
 * One run's durable state (Pi Durable's storage), for the claim
 * `attempt` of the run. Each call is one transaction in the run's
 * workspace. A write first takes a share lock on the run's row and
 * refuses when another claim has the run; it creates the run's state
 * on first use.
 */
export function durable_state(
	db: Db,
	workspace_id: string,
	run_id: string,
	attempt: number,
) {
	return {
		read<T>(fn: (reads: DurableReads) => Promise<T>) {
			return db.with_workspace(workspace_id, (client) =>
				fn(new DurableReads(client, run_id)),
			);
		},

		async write<T>(fn: (writes: DurableWrites) => Promise<T>) {
			let written = false;

			try {
				return await db.with_workspace(
					workspace_id,
					async (client) => {
						const { rows } = await client.query<{ attempts: number }>(
							'SELECT attempts FROM runs WHERE id = $1 FOR SHARE',
							[run_id],
						);

						if (rows[0]?.attempts !== attempt)
							throw new DurableClaimLost(
								`Run ${run_id} is held by another claim`,
							);

						await client.query(
							`INSERT INTO durable.runs (run_id, workspace_id)
						 VALUES ($1, $2) ON CONFLICT DO NOTHING`,
							[run_id, workspace_id],
						);

						const result = await fn(
							new DurableWrites(client, workspace_id, run_id),
						);

						written = true;

						return result;
					},
				);
			} catch (error) {
				if (written)
					throw new DurableOutcomeUnknown(
						`Run ${run_id}: committing durable state failed`,
						{ cause: error },
					);

				throw error;
			}
		},
	};
}

export type DurableState = ReturnType<typeof durable_state>;

/** Deletes a run's durable state once the run has finished. */
export async function delete_finished_durable_state(
	db: Db,
	workspace_id: string,
	run_id: string,
) {
	return db.with_workspace(workspace_id, async (client) => {
		const deleted = await client.query(
			`DELETE FROM durable.runs d USING runs r
			 WHERE d.run_id = $1 AND r.id = d.run_id
			   AND r.status IN ${finished_statuses}`,
			[run_id],
		);

		return deleted.rowCount === 1;
	});
}

/**
 * Deletes the durable state of every finished run that still has
 * some: runs whose worker stopped before deleting it. Returns how many.
 */
export async function sweep_finished_durable_state(db: Db) {
	const { rows } = await db.query<{
		run_id: string;
		run_workspace_id: string;
	}>('SELECT run_id, run_workspace_id FROM durable_state_runs()');

	let deleted = 0;

	// Each delete checks the run has finished.
	for (const row of rows) {
		if (
			await delete_finished_durable_state(
				db,
				row.run_workspace_id,
				row.run_id,
			)
		)
			deleted++;
	}

	return deleted;
}

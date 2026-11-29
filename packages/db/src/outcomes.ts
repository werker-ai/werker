import type { RunOutcomeLabel } from '@werkerai/domain';
import type { Db } from './client.ts';
import { is_quiet } from './rooms/quiet.ts';
import { outcome_statuses } from './statuses.ts';

/** What settles a stopped run's outcome, and what the classifier is shown. */
export type OutcomeSource = {
	status: string;
	quiet: boolean;
	asked: boolean;
	instructions: string;
	result: string | null;
	error: string | null;
};

/** What a run's outcome is read from; undefined for no such run. */
export function read_outcome_source(
	db: Db,
	tenant_id: string,
	run_id: string,
): Promise<OutcomeSource | undefined> {
	return db.with_tenant(tenant_id, async (client) => {
		const { rows } = await client.query<Omit<OutcomeSource, 'quiet'>>(
			`SELECT r.status, r.instructions, r.result, r.error,
			        EXISTS (SELECT 1 FROM factory_asks k
			                WHERE k.run_id = r.id AND k.message_id IS NOT NULL) AS asked
			 FROM runs r WHERE r.id = $1`,
			[run_id],
		);

		const row = rows[0];

		return row
			? { ...row, quiet: is_quiet(row.result ?? '') }
			: undefined;
	});
}

/** Sets what a run came to; null clears it. */
export function save_run_outcome(
	db: Db,
	tenant_id: string,
	run_id: string,
	outcome: RunOutcomeLabel | null,
) {
	return db.with_tenant(tenant_id, (client) =>
		client.query('UPDATE runs SET outcome = $2 WHERE id = $1', [
			run_id,
			outcome,
		]),
	);
}

/**
 * A tenant's stopped runs with no outcome yet, newest first, for a
 * backfill. Runs a classifier could not settle stay in this list.
 */
export function list_unlabelled_runs(
	db: Db,
	tenant_id: string,
	limit: number,
) {
	return db.with_tenant(tenant_id, async (client) => {
		const { rows } = await client.query<{ id: string }>(
			`SELECT id FROM runs
			 WHERE outcome IS NULL AND archived_at IS NULL
			   AND status IN ${outcome_statuses}
			 ORDER BY queued_at DESC LIMIT $1`,
			[limit],
		);

		return rows.map((row) => row.id);
	});
}

import type { ChangeAuthor, StarterChange } from '@werkerai/domain';
import type { Db } from '../client.ts';

/** Channel notified with a tenant ID when a starter or a change to one is written. */
export const starters_channel = 'starters_changed';

const active_statuses = `('queued', 'running', 'needs_input')`;

/**
 * Whether the run in SQL alias `run` proposes a change to a starter.
 * Its `starter_changes` row, written in the transaction that queues
 * it, is the one thing that says so. Like a team setup, it is not a
 * run of work: it is not scored or run again.
 */
export const is_starter_change_run = (run: string) =>
	`EXISTS (SELECT 1 FROM starter_changes sc WHERE sc.run_id = ${run}.id)`;

/** A change still being worked on: its run has not ended or proposed. */
const working = `c.proposal IS NULL AND c.applied_at IS NULL
	AND c.discarded_at IS NULL AND r.status IN ${active_statuses}`;

/** What a change by asking is queued with. */
export type StarterChangeInput = {
	starter_id: string;
	request: string;
	connection_id: string;
	model_id: string;
	/** IDs of the models the proposal may give a member. */
	offered_models: readonly string[];
	/** Names of the tools the proposal may give a member. */
	offered_tools: readonly string[];
};

/**
 * Queues the run that proposes a change to a starter, in one
 * transaction with its `starter_changes` row. A proposal still waiting
 * to be applied is discarded: the new request replaces it.
 *
 * - Nothing when there is no such starter.
 * - Refused while another change to it is being worked on.
 */
export function queue_starter_change(
	db: Db,
	tenant_id: string,
	input: StarterChangeInput,
	by?: ChangeAuthor,
) {
	return db.with_tenant(tenant_id, async (client) => {
		const starter = await client.query<{
			name: string;
			updated_at: string;
		}>(
			'SELECT name, updated_at::text FROM factory_starters WHERE id = $1 FOR UPDATE',
			[input.starter_id],
		);

		const found = starter.rows[0];

		if (!found) return undefined;

		const under_way = await client.query(
			`SELECT 1 FROM starter_changes c JOIN runs r ON r.id = c.run_id
			 WHERE c.starter_id = $1 AND ${working} LIMIT 1`,
			[input.starter_id],
		);

		if (under_way.rowCount)
			throw new TypeError(
				'A change to this starter is already being worked on. Wait for it to finish.',
			);

		await client.query(
			`UPDATE starter_changes SET discarded_at = clock_timestamp()
			 WHERE starter_id = $1 AND proposal IS NOT NULL
			 AND applied_at IS NULL AND discarded_at IS NULL`,
			[input.starter_id],
		);

		const run = await client.query<{ id: string }>(
			`INSERT INTO runs (tenant_id, connection_id, model_id, instructions)
			 VALUES ($1, $2, $3, $4) RETURNING id`,
			[
				tenant_id,
				input.connection_id,
				input.model_id,
				`Change starter ${found.name}: ${input.request}`,
			],
		);

		const run_id = run.rows[0]!.id;

		const change = await client.query<{ id: string }>(
			`INSERT INTO starter_changes (tenant_id, starter_id, run_id, request,
			   base_updated_at, offered_models, offered_tools,
			   requested_by_user_id, requested_by_label)
			 VALUES ($1, $2, $3, $4, $5::timestamptz, $6, $7, $8, $9) RETURNING id`,
			[
				tenant_id,
				input.starter_id,
				run_id,
				input.request,
				found.updated_at,
				[...input.offered_models],
				[...input.offered_tools],
				by?.actor_user_id ?? null,
				by?.actor_label ?? null,
			],
		);

		return {
			change_id: change.rows[0]!.id,
			run_id,
			starter_name: found.name,
		};
	});
}

/**
 * Records a change by asking whose run could not be queued, so the
 * starter's page says why. Nothing when there is no such starter.
 */
export function record_starter_change_failure(
	db: Db,
	tenant_id: string,
	input: { starter_id: string; request: string; error: string },
	by?: ChangeAuthor,
) {
	return db.with_tenant(tenant_id, async (client) => {
		const { rows } = await client.query<{
			id: string;
			name: string;
		}>(
			`WITH made AS (
			   INSERT INTO starter_changes (tenant_id, starter_id, request,
			     base_updated_at, error, requested_by_user_id, requested_by_label)
			   SELECT $1, id, $3, updated_at, $4, $5, $6
			   FROM factory_starters WHERE id = $2
			   RETURNING id, starter_id)
			 SELECT made.id, s.name FROM made
			 JOIN factory_starters s ON s.id = made.starter_id`,
			[
				tenant_id,
				input.starter_id,
				input.request,
				input.error.slice(0, 2000) || 'Unknown error',
				by?.actor_user_id ?? null,
				by?.actor_label ?? null,
			],
		);

		const row = rows[0];

		return row && { change_id: row.id, starter_name: row.name };
	});
}

/** A change as it is read back, before it is compared with the starter. */
export type StarterChangeRow = Omit<StarterChange, 'changes'>;

const change_select = `SELECT c.id, c.starter_id, c.run_id, c.request,
	        CASE WHEN c.applied_at IS NOT NULL THEN 'applied'
	             WHEN c.discarded_at IS NOT NULL THEN 'discarded'
	             WHEN c.proposal IS NOT NULL THEN 'proposed'
	             WHEN r.status IN ${active_statuses} THEN 'working'
	             ELSE 'failed' END AS status,
	        c.proposal,
	        (c.proposal IS NOT NULL AND c.applied_at IS NULL
	         AND c.discarded_at IS NULL
	         AND c.base_updated_at IS DISTINCT FROM s.updated_at) AS stale,
	        CASE WHEN c.run_id IS NULL THEN c.error
	             WHEN c.proposal IS NOT NULL OR c.applied_at IS NOT NULL
	               OR c.discarded_at IS NOT NULL
	               OR r.status IN ${active_statuses} THEN NULL
	             WHEN r.status = 'cancelled' THEN 'It was stopped before it proposed a change.'
	             ELSE coalesce(nullif(c.error, ''), nullif(r.error, ''),
	                           'It ended without proposing a change.')
	        END AS error,
	        c.requested_by_label AS requested_by, c.created_at::text
	 FROM starter_changes c
	 JOIN factory_starters s ON s.id = c.starter_id
	 LEFT JOIN runs r ON r.id = c.run_id`;

/** A starter's latest change by asking; null when it has none. */
export function get_latest_starter_change(
	db: Db,
	tenant_id: string,
	starter_id: string,
): Promise<StarterChangeRow | null> {
	return db.with_tenant(tenant_id, async (client) => {
		const { rows } = await client.query<StarterChangeRow>(
			`${change_select} WHERE c.starter_id = $1
			 ORDER BY c.created_at DESC, c.id LIMIT 1`,
			[starter_id],
		);

		return rows[0] ?? null;
	});
}

/** One change by asking; undefined when it is not the tenant's. */
export function get_starter_change(
	db: Db,
	tenant_id: string,
	change_id: string,
): Promise<StarterChangeRow | undefined> {
	return db.with_tenant(tenant_id, async (client) => {
		const { rows } = await client.query<StarterChangeRow>(
			`${change_select} WHERE c.id = $1`,
			[change_id],
		);

		return rows[0];
	});
}

import type {
	ChangeAuthor,
	FactoryStarterContent,
	StarterProposal,
} from '@werkerai/domain';
import type { Db, Queryable } from '../client.ts';
import type { StarterChangeRow } from './changes.ts';

/**
 * Changes to the tenant's role presets by asking. They are rows of
 * `starter_changes` with `target = 'presets'` and the presets as they
 * were when asked in `base`, run by the same worker phase as a
 * starter's (docs/ui.md "Role presets").
 */

const active_statuses = `('queued', 'running', 'needs_input')`;

/** A presets change as read back; `stale` is decided by the caller. */
export type PresetChangeRow = StarterChangeRow & {
	base: FactoryStarterContent;
};

const preset_select = `SELECT c.id, '' AS starter_id, c.run_id, c.request,
	        CASE WHEN c.applied_at IS NOT NULL THEN 'applied'
	             WHEN c.discarded_at IS NOT NULL THEN 'discarded'
	             WHEN c.proposal IS NOT NULL THEN 'proposed'
	             WHEN r.status IN ${active_statuses} THEN 'working'
	             ELSE 'failed' END AS status,
	        c.proposal, false AS stale, c.base,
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
	 LEFT JOIN runs r ON r.id = c.run_id`;

/** What a presets change is queued with. */
export type PresetChangeInput = {
	request: string;
	/** The presets now, lead first, with their defaults resolved. */
	base: FactoryStarterContent;
	/** Null when no model can run it: the change is recorded as failed. */
	model: { connection_id: string; model_id: string } | null;
	error?: string;
	offered_models: readonly string[];
	offered_tools: readonly string[];
};

/** Inserts the run, when there is a model, and the change row. */
async function insert_change(
	client: Queryable,
	tenant_id: string,
	input: PresetChangeInput,
	by?: ChangeAuthor,
) {
	const run = input.model
		? await client.query<{ id: string }>(
				`INSERT INTO runs (tenant_id, connection_id, model_id, instructions)
				 VALUES ($1, $2, $3, $4) RETURNING id`,
				[
					tenant_id,
					input.model.connection_id,
					input.model.model_id,
					`Change the role presets: ${input.request}`,
				],
			)
		: undefined;

	const run_id = run?.rows[0]?.id ?? null;

	const change = await client.query<{ id: string }>(
		`INSERT INTO starter_changes (tenant_id, target, base, run_id, request,
		   base_updated_at, offered_models, offered_tools, error,
		   requested_by_user_id, requested_by_label)
		 VALUES ($1, 'presets', $2::jsonb, $3, $4, clock_timestamp(), $5, $6,
		   $7, $8, $9) RETURNING id`,
		[
			tenant_id,
			JSON.stringify(input.base),
			run_id,
			input.request,
			[...input.offered_models],
			[...input.offered_tools],
			run_id
				? null
				: (input.error ?? 'No model can make the change.'),
			by?.actor_user_id ?? null,
			by?.actor_label ?? null,
		],
	);

	return { change_id: change.rows[0]!.id, run_id };
}

/**
 * Queues the run that proposes a change to the role presets, or
 * records why it could not run. A proposal still waiting is discarded
 * by the new request. Refused while another is being worked on.
 */
export function queue_preset_change(
	db: Db,
	tenant_id: string,
	input: PresetChangeInput,
	by?: ChangeAuthor,
) {
	return db.with_tenant(tenant_id, async (client) => {
		// One request at a time per tenant, held to the end of the transaction.
		await client.query(
			"SELECT pg_advisory_xact_lock(hashtext('preset_changes:' || $1))",
			[tenant_id],
		);

		const under_way = await client.query(
			`SELECT 1 FROM starter_changes c JOIN runs r ON r.id = c.run_id
			 WHERE c.target = 'presets' AND c.proposal IS NULL
			 AND c.applied_at IS NULL AND c.discarded_at IS NULL
			 AND r.status IN ${active_statuses} LIMIT 1`,
		);

		if (under_way.rowCount)
			throw new TypeError(
				'A change to the presets is already being worked on. Wait for it to finish.',
			);

		await client.query(
			`UPDATE starter_changes SET discarded_at = clock_timestamp()
			 WHERE target = 'presets' AND proposal IS NOT NULL
			 AND applied_at IS NULL AND discarded_at IS NULL`,
		);

		return insert_change(client, tenant_id, input, by);
	});
}

/** The tenant's latest presets change; null when it has none. */
export function get_latest_preset_change(
	db: Db,
	tenant_id: string,
): Promise<PresetChangeRow | null> {
	return db.with_tenant(tenant_id, async (client) => {
		const { rows } = await client.query<PresetChangeRow>(
			`${preset_select} WHERE c.target = 'presets'
			 ORDER BY c.created_at DESC, c.id LIMIT 1`,
		);

		return rows[0] ?? null;
	});
}

/** One presets change; undefined when it is not the tenant's or not one. */
export function get_preset_change(
	db: Db,
	tenant_id: string,
	change_id: string,
): Promise<PresetChangeRow | undefined> {
	return db.with_tenant(tenant_id, async (client) => {
		const { rows } = await client.query<PresetChangeRow>(
			`${preset_select} WHERE c.id = $1 AND c.target = 'presets'`,
			[change_id],
		);

		return rows[0];
	});
}

/**
 * Marks a waiting presets proposal decided, once: applied or
 * discarded. Returns the proposal and the run, or undefined when
 * nothing was waiting (already decided, or not the tenant's).
 */
export function decide_preset_change(
	db: Db,
	tenant_id: string,
	change_id: string,
	decision: 'applied' | 'discarded',
) {
	const column =
		decision === 'applied' ? 'applied_at' : 'discarded_at';

	return db.with_tenant(tenant_id, async (client) => {
		const { rows } = await client.query<{
			proposal: StarterProposal;
			run_id: string | null;
			request: string;
		}>(
			`UPDATE starter_changes SET ${column} = clock_timestamp()
			 WHERE id = $1 AND target = 'presets' AND proposal IS NOT NULL
			 AND applied_at IS NULL AND discarded_at IS NULL
			 RETURNING proposal, run_id, request`,
			[change_id],
		);

		return rows[0];
	});
}

import type {
	ChangeAuthor,
	ChangeTarget,
	FactoryStarterContent,
	StarterChange,
	StarterProposal,
} from '@werkerai/domain';
import type { Db, Queryable } from '../client.ts';

/**
 * Changes by asking: a run proposes a starter's team, a factory's team
 * or the tenant's role presets after what the person asked for, and
 * the person applies or discards it. One `starter_changes` row each,
 * whatever it changes (`target`); applying is the target's own
 * (`apply_starter_proposal`, `apply_factory_change`,
 * `take_preset_proposal`).
 */

/** Channel notified with a tenant ID when a starter or a change to one is written. */
export const starters_channel = 'starters_changed';

const active_statuses = `('queued', 'running', 'needs_input')`;

/**
 * Whether the run in SQL alias `run` proposes a change. Its
 * `starter_changes` row, written in the transaction that queues it, is
 * the one thing that says so. It is not a run of work: it is not
 * scored or run again.
 */
export const is_starter_change_run = (run: string) =>
	`EXISTS (SELECT 1 FROM starter_changes sc WHERE sc.run_id = ${run}.id)`;

/**
 * Whether the factory with this SQL ID is having its team fitted to
 * its brief: an `auto_apply` change whose run has not ended and that
 * is not applied. `except` is a change ID left out (`$n` or a literal).
 */
export const team_fit_under_way = (
	factory_id: string,
	except = 'NULL::uuid',
) =>
	`EXISTS (SELECT 1 FROM starter_changes fc JOIN runs fr ON fr.id = fc.run_id
	         WHERE fc.factory_id = ${factory_id} AND fc.auto_apply
	         AND fc.id IS DISTINCT FROM ${except}
	         AND fc.applied_at IS NULL AND fc.discarded_at IS NULL
	         AND fr.status IN ${active_statuses})`;

/**
 * A change as read back, before it is compared with its target. For
 * the presets `stale` is false: the caller compares `base` with them.
 */
export type ChangeRow = Omit<StarterChange, 'changes'> & {
	/** The starter's or factory's name, or "Role presets". */
	name: string;
	/** The presets as they were when asked; null for any other. */
	base: FactoryStarterContent | null;
};

const change_select = `SELECT c.id,
	        CASE c.target WHEN 'presets' THEN jsonb_build_object('kind', 'presets')
	             ELSE jsonb_build_object('kind', c.target,
	                    'id', coalesce(c.starter_id, c.factory_id)) END AS target,
	        coalesce(s.name, f.name, 'Role presets') AS name,
	        c.auto_apply, c.base, c.run_id, c.request,
	        CASE WHEN c.applied_at IS NOT NULL THEN 'applied'
	             WHEN c.discarded_at IS NOT NULL THEN 'discarded'
	             -- Applied by itself while its run ends.
	             WHEN c.auto_apply AND r.status IN ${active_statuses} THEN 'working'
	             WHEN c.proposal IS NOT NULL THEN 'proposed'
	             WHEN r.status IN ${active_statuses} THEN 'working'
	             ELSE 'failed' END AS status,
	        c.proposal,
	        (c.proposal IS NOT NULL AND c.applied_at IS NULL
	         AND c.discarded_at IS NULL
	         AND c.base_updated_at IS DISTINCT FROM
	             coalesce(s.updated_at, f.updated_at, c.base_updated_at)) AS stale,
	        CASE WHEN c.run_id IS NULL THEN c.error
	             WHEN c.applied_at IS NOT NULL OR c.discarded_at IS NOT NULL
	               OR ((c.proposal IS NULL OR c.auto_apply)
	                   AND r.status IN ${active_statuses}) THEN NULL
	             -- A proposal that was to be applied by itself and was not.
	             WHEN c.proposal IS NOT NULL THEN nullif(c.error, '')
	             WHEN r.status = 'cancelled' THEN 'It was stopped before it proposed a change.'
	             ELSE coalesce(nullif(c.error, ''), nullif(r.error, ''),
	                           'It ended without proposing a change.')
	        END AS error,
	        c.requested_by_label AS requested_by, c.created_at::text
	 FROM starter_changes c
	 LEFT JOIN factory_starters s ON s.id = c.starter_id
	 LEFT JOIN factories f ON f.id = c.factory_id
	 LEFT JOIN runs r ON r.id = c.run_id`;

/** SQL picking a target's changes, and its parameters. */
function of_target(target: ChangeTarget): [string, unknown[]] {
	switch (target.kind) {
		case 'starter':
			return ['c.starter_id = $1', [target.id]];
		case 'factory':
			return ['c.factory_id = $1', [target.id]];
		case 'presets':
			return ["c.target = 'presets'", []];
	}
}

/**
 * Locks the target until the transaction ends and reads its name and
 * when it last changed; undefined when there is no such target. The
 * presets are locked per tenant and keep their `base` instead.
 */
async function lock_target(
	client: Queryable,
	tenant_id: string,
	target: ChangeTarget,
): Promise<{ name: string; updated_at: string | null } | undefined> {
	if (target.kind === 'presets') {
		await client.query(
			"SELECT pg_advisory_xact_lock(hashtext('preset_changes:' || $1))",
			[tenant_id],
		);

		return { name: 'Role presets', updated_at: null };
	}

	// Dispatch takes the same lock on a factory before it queues a turn.
	const table =
		target.kind === 'starter' ? 'factory_starters' : 'factories';

	const { rows } = await client.query<{
		name: string;
		updated_at: string;
	}>(
		`SELECT name, updated_at::text FROM ${table} WHERE id = $1 FOR UPDATE`,
		[target.id],
	);

	return rows[0];
}

/** What a change by asking is queued with. */
export type ChangeInput = {
	request: string;
	/** Null when no model can run it: the change is recorded as failed. */
	model: { connection_id: string; model_id: string } | null;
	/** Why there is no model, when there is none. */
	error?: string | undefined;
	/** IDs of the models the proposal may give a member. */
	offered_models: readonly string[];
	/** Names of the tools the proposal may give a member. */
	offered_tools: readonly string[];
	/** The presets now, lead first; only for a change to them. */
	base?: FactoryStarterContent | undefined;
	/** Apply it as soon as it is proposed: a new factory's team fitted to its brief. */
	auto_apply?: boolean | undefined;
};

/**
 * Queues the run that proposes a change, in one transaction with its
 * change row, or records why it could not run (`run_id` null). A
 * proposal still waiting is discarded by the new request.
 *
 * - Nothing when there is no such target.
 * - Refused while another change to it is being worked on.
 */
export function queue_change(
	db: Db,
	tenant_id: string,
	target: ChangeTarget,
	input: ChangeInput,
	by?: ChangeAuthor,
) {
	return db.with_tenant(tenant_id, async (client) => {
		const found = await lock_target(client, tenant_id, target);

		if (!found) return undefined;

		const [where, params] = of_target(target);

		const under_way = await client.query(
			`SELECT 1 FROM starter_changes c JOIN runs r ON r.id = c.run_id
			 WHERE ${where} AND c.proposal IS NULL AND c.applied_at IS NULL
			 AND c.discarded_at IS NULL AND r.status IN ${active_statuses} LIMIT 1`,
			params,
		);

		if (under_way.rowCount)
			throw new TypeError(
				`A change to ${found.name} is already being worked on. Wait for it to finish.`,
			);

		await client.query(
			`UPDATE starter_changes c SET discarded_at = clock_timestamp()
			 WHERE ${where} AND c.proposal IS NOT NULL
			 AND c.applied_at IS NULL AND c.discarded_at IS NULL`,
			params,
		);

		const run = input.model
			? await client.query<{ id: string }>(
					`INSERT INTO runs (tenant_id, connection_id, model_id, instructions)
					 VALUES ($1, $2, $3, $4) RETURNING id`,
					[
						tenant_id,
						input.model.connection_id,
						input.model.model_id,
						`Change ${found.name}: ${input.request}`,
					],
				)
			: undefined;

		const run_id = run?.rows[0]?.id ?? null;

		const change = await client.query<{ id: string }>(
			`INSERT INTO starter_changes (tenant_id, target, starter_id, factory_id,
			   base, auto_apply, run_id, request, base_updated_at, offered_models,
			   offered_tools, error, requested_by_user_id, requested_by_label)
			 VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7, $8,
			   coalesce($9::timestamptz, clock_timestamp()), $10, $11, $12, $13, $14)
			 RETURNING id`,
			[
				tenant_id,
				target.kind,
				target.kind === 'starter' ? target.id : null,
				target.kind === 'factory' ? target.id : null,
				input.base ? JSON.stringify(input.base) : null,
				input.auto_apply ?? false,
				run_id,
				input.request,
				found.updated_at,
				[...input.offered_models],
				[...input.offered_tools],
				run_id
					? null
					: (input.error || 'No model can make the change.').slice(
							0,
							2000,
						),
				by?.actor_user_id ?? null,
				by?.actor_label ?? null,
			],
		);

		return {
			change_id: change.rows[0]!.id,
			run_id,
			name: found.name,
		};
	});
}

/** A target's latest change by asking; null when it has none. */
export function get_latest_change(
	db: Db,
	tenant_id: string,
	target: ChangeTarget,
): Promise<ChangeRow | null> {
	const [where, params] = of_target(target);

	return db.with_tenant(tenant_id, async (client) => {
		const { rows } = await client.query<ChangeRow>(
			`${change_select} WHERE ${where}
			 ORDER BY c.created_at DESC, c.id LIMIT 1`,
			params,
		);

		return rows[0] ?? null;
	});
}

/** One change by asking; undefined when it is not the tenant's. */
export function get_change(
	db: Db,
	tenant_id: string,
	change_id: string,
): Promise<ChangeRow | undefined> {
	return db.with_tenant(tenant_id, async (client) => {
		const { rows } = await client.query<ChangeRow>(
			`${change_select} WHERE c.id = $1`,
			[change_id],
		);

		return rows[0];
	});
}

/**
 * Discards a waiting proposal; nothing is written to its target.
 * Undefined when the change is not the tenant's or has no proposal
 * waiting.
 */
export function discard_change(
	db: Db,
	tenant_id: string,
	change_id: string,
): Promise<ChangeRow | undefined> {
	return db.with_tenant(tenant_id, async (client) => {
		const discarded = await client.query(
			`UPDATE starter_changes SET discarded_at = clock_timestamp()
			 WHERE id = $1 AND proposal IS NOT NULL
			 AND applied_at IS NULL AND discarded_at IS NULL`,
			[change_id],
		);

		if (!discarded.rowCount) return undefined;

		const { rows } = await client.query<ChangeRow>(
			`${change_select} WHERE c.id = $1`,
			[change_id],
		);

		return rows[0];
	});
}

/**
 * Records why a proposal that was to be applied by itself was not, so
 * the factory's page says why. The proposal stays, to be applied or
 * discarded by a person.
 */
export function record_change_error(
	db: Db,
	tenant_id: string,
	change_id: string,
	error: string,
) {
	return db.with_tenant(tenant_id, (client) =>
		client.query(
			`UPDATE starter_changes SET error = $2
			 WHERE id = $1 AND applied_at IS NULL`,
			[change_id, error.slice(0, 2000) || 'Unknown error'],
		),
	);
}

/**
 * Marks a waiting presets proposal applied, once, and returns it with
 * its run and request; the caller writes the presets. Undefined when
 * nothing was waiting (already decided, or not the tenant's).
 */
export function take_preset_proposal(
	db: Db,
	tenant_id: string,
	change_id: string,
) {
	return db.with_tenant(tenant_id, async (client) => {
		const { rows } = await client.query<{
			proposal: StarterProposal;
			run_id: string | null;
			request: string;
		}>(
			`UPDATE starter_changes SET applied_at = clock_timestamp()
			 WHERE id = $1 AND target = 'presets' AND proposal IS NOT NULL
			 AND applied_at IS NULL AND discarded_at IS NULL
			 RETURNING proposal, run_id, request`,
			[change_id],
		);

		return rows[0];
	});
}

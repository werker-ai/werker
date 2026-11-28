import type {
	ChangeAuthor,
	Factory,
	FactoryStarterContent,
	StarterProposal,
} from '@werkerai/domain';
import type { Db } from '../client.ts';
import { factory_select } from '../factories.ts';
import {
	record_baseline,
	record_version,
} from '../versions/record.ts';

/** What a change-by-asking run works from: its target as it is now. */
export type StarterChangeSource = {
	/**
	 * A starter, the tenant's two role presets as a team of two, or a
	 * factory's team.
	 */
	target: 'starter' | 'presets' | 'factory';
	change_id: string;
	starter_id: string;
	/** The starter's name, or the factory's. */
	starter_name: string;
	/** The starter's description, or what the factory works on. */
	starter_description: string;
	/** What the person asked for, as typed. */
	request: string;
	/**
	 * The starter's team and room settings now; null for a factory,
	 * whose team is read from `factory`.
	 */
	content: FactoryStarterContent | null;
	/** The factory whose team it changes, as it is now; else null. */
	factory: Factory | null;
	/** A new factory's team fitted to its brief: applied when proposed. */
	auto_apply: boolean;
	/** IDs of the models a member may be given, decided when queued. */
	offered_models: string[];
	/** Names of the tools a member may be given, decided when queued. */
	offered_tools: string[];
	/** A proposal is saved: a retried run has nothing to do. */
	proposed: boolean;
};

/** The change a run proposes; undefined when the run is not one. */
export function load_starter_change(
	db: Db,
	tenant_id: string,
	run_id: string,
): Promise<StarterChangeSource | undefined> {
	return db.with_tenant(tenant_id, async (client) => {
		const { rows } = await client.query<
			Omit<StarterChangeSource, 'factory'> & {
				factory_id: string | null;
			}
		>(
			`SELECT c.target, c.id AS change_id, c.factory_id,
			        coalesce(s.id::text, '') AS starter_id,
			        coalesce(s.name, f.name, 'Role presets') AS starter_name,
			        coalesce(s.description, f.description, '') AS starter_description,
			        c.request,
			        CASE WHEN c.target = 'presets' THEN c.base
			             WHEN c.target = 'starter' THEN jsonb_build_object(
			               'teams', s.teams, 'members', s.members,
			               'conversation_prompt', s.conversation_prompt,
			               'turn_limit', s.turn_limit, 'listen', s.listen)
			        END AS content,
			        c.auto_apply, c.offered_models, c.offered_tools,
			        c.proposal IS NOT NULL AS proposed
			 FROM starter_changes c
			 LEFT JOIN factory_starters s ON s.id = c.starter_id
			 LEFT JOIN factories f ON f.id = c.factory_id
			 WHERE c.run_id = $1`,
			[run_id],
		);

		const row = rows[0];

		if (!row) return undefined;

		const { factory_id, ...source } = row;

		const factory = factory_id
			? ((
					await client.query<Factory>(
						`${factory_select} WHERE f.id = $1`,
						[factory_id],
					)
				).rows[0] ?? null)
			: null;

		return { ...source, factory };
	});
}

/**
 * Saves what a change-by-asking run proposes. Saved once: a second
 * call for the same change, from a retried or re-claimed run, changes
 * nothing and returns false. An attempt that no longer holds the run's
 * lease throws and saves nothing.
 */
export function save_starter_proposal(
	db: Db,
	tenant_id: string,
	run_id: string,
	run_attempts: number,
	proposal: StarterProposal,
) {
	return db.with_tenant(tenant_id, async (client) => {
		await client.query(
			'SELECT id FROM runs WHERE id = $1 FOR UPDATE',
			[run_id],
		);

		const { rows } = await client.query<{
			id: string;
			proposed: boolean;
			live: boolean;
		}>(
			`SELECT c.id, c.proposal IS NOT NULL AS proposed,
			        (r.status = 'running' AND r.attempts = $2
			         AND r.lease_until > clock_timestamp()) AS live
			 FROM starter_changes c JOIN runs r ON r.id = c.run_id
			 WHERE c.run_id = $1 FOR UPDATE OF c`,
			[run_id, run_attempts],
		);

		const row = rows[0];

		if (!row) throw new Error('This run does not propose a change.');

		if (row.proposed) return false;

		if (!row.live)
			throw new Error('This run no longer holds the change.');

		await client.query(
			'UPDATE starter_changes SET proposal = $2::jsonb WHERE id = $1',
			[row.id, JSON.stringify(proposal)],
		);

		return true;
	});
}

/**
 * Writes a waiting proposal to its starter, in one transaction: the
 * starter's members and room settings become the proposal's, and that
 * is recorded as its next version with the request as the reason and
 * the run that proposed it. Refused when there is no proposal waiting,
 * or the starter changed after it was asked. Undefined when the change
 * is not the tenant's.
 */
export function apply_starter_proposal(
	db: Db,
	tenant_id: string,
	change_id: string,
	by?: ChangeAuthor,
) {
	return db.with_tenant(tenant_id, async (client) => {
		const { rows } = await client.query<{
			starter_id: string;
			starter_name: string;
			run_id: string | null;
			request: string;
			proposal: StarterProposal | null;
			decided: boolean;
			stale: boolean;
		}>(
			`SELECT s.id AS starter_id, s.name AS starter_name, c.run_id,
			        c.request, c.proposal,
			        (c.applied_at IS NOT NULL OR c.discarded_at IS NOT NULL) AS decided,
			        c.base_updated_at IS DISTINCT FROM s.updated_at AS stale
			 FROM starter_changes c JOIN factory_starters s ON s.id = c.starter_id
			 WHERE c.id = $1 FOR UPDATE OF c, s`,
			[change_id],
		);

		const row = rows[0];

		if (!row) return undefined;

		if (!row.proposal || row.decided)
			throw new TypeError('There is no proposed change to apply.');

		if (row.stale)
			throw new TypeError(
				'The starter changed after this was proposed. Ask again.',
			);

		const entity = {
			type: 'factory_starter',
			id: row.starter_id,
		} as const;

		const { content } = row.proposal;

		await record_baseline(client, tenant_id, entity);
		await client.query(
			`UPDATE factory_starters SET members = $2::jsonb, conversation_prompt = $3,
			        turn_limit = $4, listen = $5, updated_at = clock_timestamp()
			 WHERE id = $1`,
			[
				row.starter_id,
				JSON.stringify(content.members),
				content.conversation_prompt,
				content.turn_limit,
				content.listen,
			],
		);
		await record_version(client, tenant_id, entity, {
			source: by?.source ?? 'system',
			actor_user_id: by?.actor_user_id ?? null,
			actor_label: by?.actor_label ?? null,
			reason: row.request,
			run_id: row.run_id,
		});
		await client.query(
			'UPDATE starter_changes SET applied_at = clock_timestamp() WHERE id = $1',
			[change_id],
		);

		return {
			starter_id: row.starter_id,
			starter_name: row.starter_name,
		};
	});
}

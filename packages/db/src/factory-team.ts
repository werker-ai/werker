import type {
	ChangeAuthor,
	FactoryMember,
	FactoryTeam,
	FactoryTeamSetup,
	TeamDraft,
	WorkBrief,
} from '@werkerai/domain';
import type { Db, Queryable } from './client.ts';
import {
	add_member,
	rewrite_member,
	teams_now,
	write_teams,
	written_places,
} from './teams/setup.ts';
import {
	record_baseline,
	record_factory_versions,
	record_version,
} from './versions/record.ts';

const active_statuses = `('queued', 'running', 'needs_input')`;

/** A setup whose run has not ended and has not written the team yet. */
const working = `s.applied_at IS NULL AND r.status IN ${active_statuses}`;

/**
 * Whether the run in SQL alias `run` is a team-setup run: the run that
 * writes a factory's team from its brief. Its `factory_team_setups`
 * row, written in the transaction that queues it, is the one thing
 * that says so; a setup run is otherwise a plain prompt run. Such a
 * run is not a run of work: it is not scored, run again, or counted
 * in per-run averages.
 */
export const is_team_setup_run = (run: string) =>
	`EXISTS (SELECT 1 FROM factory_team_setups ts WHERE ts.run_id = ${run}.id)`;

/** The team's own write, when nobody is named for it. */
const from_brief: ChangeAuthor = {
	source: 'system',
	reason: 'Team set up from the brief',
};

/**
 * Queues the run that writes a factory's team from its brief, in one
 * transaction with its setup record. `brief`, when given, is saved as
 * the factory's description first.
 *
 * - Nothing when there is no such factory.
 * - A setup already under way is returned instead of starting another.
 * - Refused while the team has turns queued, running or waiting, as a
 *   member is not changed while its team is working.
 */
export function queue_team_setup(
	db: Db,
	tenant_id: string,
	input: {
		factory_id: string;
		connection_id: string;
		model_id: string;
		brief?: string | undefined;
	},
	by?: ChangeAuthor,
) {
	const entity = { type: 'factory', id: input.factory_id } as const;

	return db.with_tenant(tenant_id, async (client) => {
		// Dispatch takes the same lock before it queues a turn.
		const factory = await client.query<{
			name: string;
			description: string;
		}>(
			'SELECT name, description FROM factories WHERE id = $1 FOR UPDATE',
			[input.factory_id],
		);

		const found = factory.rows[0];

		if (!found) return undefined;

		const under_way = await client.query<{ run_id: string }>(
			`SELECT s.run_id FROM factory_team_setups s JOIN runs r ON r.id = s.run_id
			 WHERE s.factory_id = $1 AND ${working} LIMIT 1`,
			[input.factory_id],
		);

		if (under_way.rows[0])
			return { run_id: under_way.rows[0].run_id, queued: false };

		const turns = await client.query(
			`SELECT 1 FROM factory_turns t JOIN runs r ON r.id = t.run_id
			 WHERE t.factory_id = $1 AND r.status IN ${active_statuses} LIMIT 1`,
			[input.factory_id],
		);

		if (turns.rowCount)
			throw new TypeError(
				'This team has work in progress. Try again when it has finished.',
			);

		const brief = (input.brief ?? found.description).trim();

		if (!brief)
			throw new TypeError('Say what the team works on first.');

		if (brief !== found.description) {
			await record_baseline(client, tenant_id, entity);
			await client.query(
				'UPDATE factories SET description = $2 WHERE id = $1',
				[input.factory_id, brief],
			);
			await record_version(client, tenant_id, entity, by);
		}

		const run = await client.query<{ id: string }>(
			`INSERT INTO runs (tenant_id, connection_id, model_id, instructions)
			 VALUES ($1, $2, $3, $4) RETURNING id`,
			[
				tenant_id,
				input.connection_id,
				input.model_id,
				`Set up the team of ${found.name} from its brief: ${brief}`,
			],
		);

		const run_id = run.rows[0]!.id;

		await client.query(
			`INSERT INTO factory_team_setups (tenant_id, factory_id, run_id)
			 VALUES ($1, $2, $3)`,
			[tenant_id, input.factory_id, run_id],
		);

		return { run_id, queued: true };
	});
}

/** Records a setup that could not be queued, so its factory's page says why. */
export function record_team_setup_failure(
	db: Db,
	tenant_id: string,
	factory_id: string,
	error: string,
) {
	return db.with_tenant(tenant_id, (client) =>
		client.query(
			`INSERT INTO factory_team_setups (tenant_id, factory_id, error)
			 SELECT $1, id, $3 FROM factories WHERE id = $2`,
			[
				tenant_id,
				factory_id,
				error.slice(0, 2000) || 'Unknown error',
			],
		),
	);
}

/**
 * A factory's latest team setup and how it stands; null when its team
 * was never written from a brief. A setup that wrote the team is done
 * whatever became of its run afterwards.
 */
export function get_team_setup(
	db: Db,
	tenant_id: string,
	factory_id: string,
): Promise<FactoryTeamSetup | null> {
	return db.with_tenant(tenant_id, async (client) => {
		const { rows } = await client.query<FactoryTeamSetup>(
			`SELECT s.id, s.run_id, s.created_at::text,
			        CASE WHEN s.applied_at IS NOT NULL THEN 'done'
			             WHEN r.status IN ${active_statuses} THEN 'working'
			             ELSE 'failed' END AS status,
			        CASE WHEN s.applied_at IS NOT NULL OR r.status IN ${active_statuses} THEN NULL
			             WHEN s.run_id IS NULL THEN s.error
			             WHEN r.status = 'cancelled' THEN 'It was stopped before the team was written.'
			             ELSE coalesce(nullif(r.error, ''), 'It ended without writing a team.')
			        END AS error
			 FROM factory_team_setups s LEFT JOIN runs r ON r.id = s.run_id
			 WHERE s.factory_id = $1
			 ORDER BY s.created_at DESC, s.id LIMIT 1`,
			[factory_id],
		);

		return rows[0] ?? null;
	});
}

/** What a team setup run works from: its factory as it is now. */
export type TeamSetupSource = {
	factory_id: string;
	factory_name: string;
	/** What the team works on: the factory's description. */
	brief: string;
	/** What done means and what was assumed; null without a brief. */
	work_brief: WorkBrief | null;
	/** The team was already written: a retried run has nothing to do. */
	applied: boolean;
	/**
	 * The factory lead, then the others in the places they are written
	 * back: team by team, each team's lead first.
	 */
	members: FactoryMember[];
	/** The factory's teams now, in order. */
	teams: FactoryTeam[];
	/** The tenant's specialist preset's tools; null when it has none saved. */
	preset_tools: string[] | null;
};

const members_in_order = `SELECT m.id, m.agent_id, a.name, a.instructions, m.role,
	        m.team_id, m.responsibilities, m.model_id, m.allowed_tools
	 FROM factory_members m JOIN agents a ON a.id = m.agent_id AND a.tenant_id = m.tenant_id
	 LEFT JOIN factory_teams t ON t.id = m.team_id
	 WHERE m.factory_id = $1
	 ORDER BY m.role <> 'lead', t.position, m.role <> 'team_lead', m.id`;

/** The factory a run sets up the team of; null when the run is not one. */
export function load_team_setup(
	db: Db,
	tenant_id: string,
	run_id: string,
): Promise<TeamSetupSource | null> {
	return db.with_tenant(tenant_id, async (client) => {
		const setup = await client.query<{
			factory_id: string;
			factory_name: string;
			brief: string;
			work_brief: WorkBrief | null;
			applied: boolean;
			preset_tools: string[] | null;
		}>(
			`SELECT s.factory_id, f.name AS factory_name, f.description AS brief,
			        f.brief AS work_brief,
			        s.applied_at IS NOT NULL AS applied,
			        (SELECT p.allowed_tools FROM factory_presets p
			         WHERE p.tenant_id = s.tenant_id AND p.role = 'member') AS preset_tools
			 FROM factory_team_setups s JOIN factories f ON f.id = s.factory_id
			 WHERE s.run_id = $1`,
			[run_id],
		);

		const row = setup.rows[0];

		if (!row) return null;

		const members = await client.query<FactoryMember>(
			members_in_order,
			[row.factory_id],
		);

		return {
			...row,
			members: members.rows,
			teams: await teams_now(client, row.factory_id),
		};
	});
}

/**
 * Writes the members of a written team and its teams. Team leads are
 * made members first, so a team never has two leads on the way.
 */
async function write_members(
	client: Queryable,
	tenant_id: string,
	factory_id: string,
	team: TeamDraft,
	now: { lead: FactoryMember; specialists: FactoryMember[] },
) {
	const teams = await write_teams(
		client,
		tenant_id,
		factory_id,
		team,
	);

	await client.query(
		`UPDATE factory_members SET role = 'member'
		 WHERE factory_id = $1 AND role = 'team_lead'`,
		[factory_id],
	);
	await rewrite_member(client, now.lead, team.lead);

	for (const [index, place] of written_places(team).entries()) {
		const member = now.specialists[index];

		const placed = {
			role: place.role,
			team_id: teams.ids[place.team] ?? teams.ids[0]!,
		};

		if (member)
			await rewrite_member(client, member, place.member, placed);
		else
			await add_member(
				client,
				tenant_id,
				factory_id,
				place.member,
				(now.specialists[0] ?? now.lead).model_id,
				placed,
			);
	}

	// Their rooms become the leads' (factory_threads.team_id SET NULL).
	if (teams.unused.length)
		await client.query(
			'DELETE FROM factory_teams WHERE id = ANY($1::uuid[])',
			[teams.unused],
		);
}

/**
 * Writes the team a setup run's generator defined, in one transaction:
 * its teams (renamed, reordered, added, and those no longer wanted
 * deleted, their rooms becoming the leads'), every existing member
 * rewritten in place and moved to its place's team and role (its model
 * kept, its tools only narrowed), members beyond those added on the
 * first specialist's model, and one version of the factory and of each
 * member's agent recorded.
 *
 * Written once: a second call for the same setup, from a retried or
 * re-claimed run, changes nothing and returns false. An attempt that
 * no longer holds the run's lease throws and writes nothing.
 */
export function apply_team_setup(
	db: Db,
	tenant_id: string,
	run_id: string,
	attempt: number,
	team: TeamDraft,
	by: ChangeAuthor = from_brief,
) {
	return db.with_tenant(tenant_id, async (client) => {
		await client.query(
			'SELECT id FROM runs WHERE id = $1 FOR UPDATE',
			[run_id],
		);

		const setup = await client.query<{
			id: string;
			factory_id: string;
			applied: boolean;
			live: boolean;
		}>(
			`SELECT s.id, s.factory_id, s.applied_at IS NOT NULL AS applied,
			        (r.status = 'running' AND r.attempts = $2
			         AND r.lease_until > clock_timestamp()) AS live
			 FROM factory_team_setups s JOIN runs r ON r.id = s.run_id
			 WHERE s.run_id = $1 FOR UPDATE OF s`,
			[run_id, attempt],
		);

		const row = setup.rows[0];

		if (!row) throw new Error('This run does not set up a team.');

		if (row.applied) return false;

		if (!row.live)
			throw new Error('This run no longer holds the team setup.');

		await client.query(
			'SELECT id FROM factories WHERE id = $1 FOR UPDATE',
			[row.factory_id],
		);

		const { rows: members } = await client.query<FactoryMember>(
			members_in_order,
			[row.factory_id],
		);

		const lead = members.find((member) => member.role === 'lead');
		const specialists = members.filter((m) => m.role !== 'lead');
		const places = written_places(team);

		if (!lead || places.length < specialists.length)
			throw new Error(
				'The team changed while it was being set up. Nothing was written.',
			);

		await record_baseline(client, tenant_id, {
			type: 'factory',
			id: row.factory_id,
		});

		for (const member of members)
			await record_baseline(client, tenant_id, {
				type: 'agent',
				id: member.agent_id,
			});

		await write_members(client, tenant_id, row.factory_id, team, {
			lead,
			specialists,
		});

		// One version of each member's agent and one of the factory.
		await record_factory_versions(
			client,
			tenant_id,
			row.factory_id,
			by,
		);
		await client.query(
			'UPDATE factory_team_setups SET applied_at = now() WHERE id = $1',
			[row.id],
		);

		return true;
	});
}

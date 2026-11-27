import type { ChangeAuthor, FactoryRole } from '@werkerai/domain';
import { guard_factory_work } from '../agent-work-guard.ts';
import type { Db, Queryable } from '../client.ts';
import { insert_member_agent } from '../factories.ts';
import {
	record_baseline,
	record_factory_versions,
} from '../versions/record.ts';

/** One team as an edit leaves it: an existing one by ID, or a new one. */
export type TeamsEditTeam = {
	id: string | null;
	name: string;
	purpose: string;
};

/**
 * One member as an edit leaves it. `team` is an index into the edit's
 * teams; null only for the factory lead. A member with no `agent_id` is
 * new and gets its own agent, written out in full.
 */
export type TeamsEditMember =
	| { agent_id: string; role: FactoryRole; team: number | null }
	| {
			agent_id: null;
			role: FactoryRole;
			team: number;
			agent: { name: string; instructions: string };
			responsibilities: string;
			model_id: string;
			allowed_tools: readonly string[];
	  };

/** A factory's teams and members as they are to be saved, already checked. */
export type TeamsEdit = {
	teams: readonly TeamsEditTeam[];
	members: readonly TeamsEditMember[];
};

/**
 * Why an edit does not fit the factory as it is inside the
 * transaction: a team or member it names that the factory does not
 * have, or a member of the factory it leaves out.
 */
async function check_fit(
	client: Queryable,
	factory_id: string,
	edit: TeamsEdit,
) {
	const [teams, members] = await Promise.all([
		client.query<{ id: string }>(
			'SELECT id FROM factory_teams WHERE factory_id = $1',
			[factory_id],
		),
		client.query<{ agent_id: string }>(
			'SELECT agent_id FROM factory_members WHERE factory_id = $1',
			[factory_id],
		),
	]);

	const team_ids = new Set(teams.rows.map((row) => row.id));
	const agent_ids = members.rows.map((row) => row.agent_id);

	const named = edit.members.flatMap((member) =>
		member.agent_id === null ? [] : [member.agent_id],
	);

	if (edit.teams.some((team) => team.id && !team_ids.has(team.id)))
		throw new TypeError(
			'A team in this edit is not one of the factory’s.',
		);

	if (named.some((agent_id) => !agent_ids.includes(agent_id)))
		throw new TypeError(
			'A member in this edit is not one of the factory’s.',
		);

	if (agent_ids.some((agent_id) => !named.includes(agent_id)))
		throw new TypeError(
			'The factory changed while you edited its teams. Open it again and redo the edit.',
		);
}

/**
 * Puts the teams in the edit's order, renamed, and creates the new
 * ones; returns their IDs in that order. Every team is first given its
 * own ID as a name, so two teams can swap names without a moment where
 * both have the same one (`factory_teams_name`).
 */
async function write_teams(
	client: Queryable,
	tenant_id: string,
	factory_id: string,
	teams: readonly TeamsEditTeam[],
) {
	await client.query(
		'UPDATE factory_teams SET name = id::text WHERE factory_id = $1',
		[factory_id],
	);

	const ids: string[] = [];

	for (const [position, team] of teams.entries()) {
		const { rows } = team.id
			? await client.query<{ id: string }>(
					`UPDATE factory_teams SET name = $3, purpose = $4, position = $5
					 WHERE factory_id = $1 AND id = $2 RETURNING id`,
					[factory_id, team.id, team.name, team.purpose, position],
				)
			: await client.query<{ id: string }>(
					`INSERT INTO factory_teams (tenant_id, factory_id, name, purpose, position)
					 VALUES ($1, $2, $3, $4, $5) RETURNING id`,
					[tenant_id, factory_id, team.name, team.purpose, position],
				);

		ids.push(rows[0]!.id);
	}

	return ids;
}

/**
 * Sets each member's role and team, and creates the new members with
 * their own agents. Team leads are first made members, so a team can
 * change its lead without two leads at once (`factory_one_team_lead`).
 */
async function write_members(
	client: Queryable,
	tenant_id: string,
	factory_id: string,
	members: readonly TeamsEditMember[],
	team_ids: readonly string[],
) {
	await client.query(
		`UPDATE factory_members SET role = 'member'
		 WHERE factory_id = $1 AND role = 'team_lead'`,
		[factory_id],
	);

	const team_of = (member: TeamsEditMember) =>
		member.role === 'lead'
			? null
			: (team_ids[member.team ?? 0] ?? null);

	for (const member of members) {
		if (member.agent_id !== null) {
			await client.query(
				`UPDATE factory_members SET role = $3, team_id = $4
				 WHERE factory_id = $1 AND agent_id = $2`,
				[factory_id, member.agent_id, member.role, team_of(member)],
			);

			continue;
		}

		const agent_id = await insert_member_agent(client, tenant_id, {
			agent: member.agent,
			role: member.role,
			responsibilities: member.responsibilities,
			model_id: member.model_id,
			allowed_tools: member.allowed_tools,
		});

		await client.query(
			`INSERT INTO factory_members (tenant_id, factory_id, agent_id, role, responsibilities, model_id, allowed_tools, team_id)
			 VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
			[
				tenant_id,
				factory_id,
				agent_id,
				member.role,
				member.responsibilities,
				member.model_id,
				[...member.allowed_tools],
				team_of(member),
			],
		);
	}
}

/**
 * Saves a factory's teams and who is in them in one tenant
 * transaction, and records the factory's next version: teams created,
 * renamed, reordered or removed (a removed team's rooms become rooms of
 * the leads), members' roles and teams set, and new members created
 * with their own agents. Every member of the factory must be in the
 * edit; none is removed. The edit arrives checked
 * (`team_plan_problems`); the database still holds one factory lead,
 * one lead per team and different team names. Refused while the
 * factory is working or being set up from its brief. False when there
 * is no such factory.
 */
export function update_factory_teams(
	db: Db,
	tenant_id: string,
	factory_id: string,
	edit: TeamsEdit,
	by?: ChangeAuthor,
) {
	return db.with_tenant(tenant_id, async (client) => {
		const locked = await client.query(
			'SELECT 1 FROM factories WHERE id = $1 FOR UPDATE',
			[factory_id],
		);

		if (!locked.rowCount) return false;

		await guard_factory_work(client, factory_id);
		await check_fit(client, factory_id, edit);
		await record_baseline(client, tenant_id, {
			type: 'factory',
			id: factory_id,
		});

		const team_ids = await write_teams(
			client,
			tenant_id,
			factory_id,
			edit.teams,
		);

		await write_members(
			client,
			tenant_id,
			factory_id,
			edit.members,
			team_ids,
		);

		await client.query(
			'DELETE FROM factory_teams WHERE factory_id = $1 AND NOT (id = ANY($2::uuid[]))',
			[factory_id, team_ids],
		);

		await record_factory_versions(client, tenant_id, factory_id, by);

		return true;
	});
}

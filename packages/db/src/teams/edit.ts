import type {
	ChangeAuthor,
	FactoryRole,
	FactoryRoomSettings,
} from '@werkerai/domain';
import { guard_factory_work } from '../factories/work-guard.ts';
import type { Db, Queryable } from '../client/client.ts';
import { insert_member_agent } from '../factories/factories.ts';
import {
	record_baseline,
	record_factory_versions,
} from '../versions/record.ts';
import { remove_members } from './remove.ts';

/** One team as an edit leaves it: an existing one by ID, or a new one. */
export type TeamsEditTeam = {
	id: string | null;
	name: string;
	purpose: string;
};

/** What a member is told and given, written out in full. */
export type TeamsEditFields = {
	agent: { name: string; instructions: string };
	responsibilities: string;
	model_id: string;
	allowed_tools: readonly string[];
	/** Null or absent: the default image. */
	sandbox_image?: string | null;
};

/**
 * One member as an edit leaves it. `team` is an index into the edit's
 * teams; null only for the factory lead. A member with no `agent_id` is
 * new and gets its own agent. A member the factory has keeps what it
 * is told unless `fields` rewrites it (an applied change by asking).
 */
export type TeamsEditMember =
	| {
			agent_id: string;
			role: FactoryRole;
			team: number | null;
			fields?: TeamsEditFields;
	  }
	| ({
			agent_id: null;
			role: FactoryRole;
			team: number;
	  } & TeamsEditFields);

/** A factory's teams and members as they are to be saved, already checked. */
export type TeamsEdit = {
	teams: readonly TeamsEditTeam[];
	members: readonly TeamsEditMember[];
	/** Agents of the members it removes; their messages and turns stay. */
	removed?: readonly string[];
	/** Room settings to write; as they are without. */
	room?: FactoryRoomSettings;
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
			'SELECT agent_id FROM factory_members WHERE factory_id = $1 AND removed_at IS NULL',
			[factory_id],
		),
	]);

	const team_ids = new Set(teams.rows.map((row) => row.id));
	const agent_ids = members.rows.map((row) => row.agent_id);

	const named = [
		...edit.members.flatMap((member) =>
			member.agent_id === null ? [] : [member.agent_id],
		),
		...(edit.removed ?? []),
	];

	if (edit.teams.some((team) => team.id && !team_ids.has(team.id)))
		throw new TypeError(
			'A team in this edit is not one of the factory’s.',
		);

	if (named.some((agent_id) => !agent_ids.includes(agent_id)))
		throw new TypeError(
			'A member in this edit is not one of the factory’s.',
		);

	if (
		named.length !== new Set(named).size ||
		agent_ids.some((agent_id) => !named.includes(agent_id))
	)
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
export async function write_teams(
	client: Queryable,
	workspace_id: string,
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
					`INSERT INTO factory_teams (workspace_id, factory_id, name, purpose, position)
					 VALUES ($1, $2, $3, $4, $5) RETURNING id`,
					[
						workspace_id,
						factory_id,
						team.name,
						team.purpose,
						position,
					],
				);

		ids.push(rows[0]!.id);
	}

	return ids;
}

/** Rewrites what a member the factory has is told and given. */
async function rewrite_member(
	client: Queryable,
	workspace_id: string,
	factory_id: string,
	agent_id: string,
	fields: TeamsEditFields,
) {
	await record_baseline(client, workspace_id, {
		type: 'agent',
		id: agent_id,
	});

	const before = await client.query<{ instructions: string }>(
		'SELECT instructions FROM agents WHERE id = $1',
		[agent_id],
	);

	await client.query(
		`UPDATE agents SET name = $2, instructions = $3, updated_at = now()
		 WHERE id = $1`,
		[agent_id, fields.agent.name, fields.agent.instructions],
	);

	// A procedure worked out for the old role may no longer fit.
	if (before.rows[0]?.instructions !== fields.agent.instructions)
		await client.query(
			`UPDATE agent_equipment SET status = 'stale', stale_reason = 'agent edited'
			 WHERE agent_id = $1 AND status = 'active'`,
			[agent_id],
		);

	await client.query(
		`UPDATE factory_members
		 SET responsibilities = $3, model_id = $4, allowed_tools = $5, sandbox_image = $6
		 WHERE factory_id = $1 AND agent_id = $2`,
		[
			factory_id,
			agent_id,
			fields.responsibilities,
			fields.model_id,
			[...fields.allowed_tools],
			fields.sandbox_image ?? null,
		],
	);
}

/**
 * Removes the members the edit leaves out, then sets each member's
 * role and team, rewrites what it says, and creates the new members
 * with their own agents. Team leads are first made members and the
 * factory lead is written last, so the factory never has two leads, or
 * a team two, on the way (`factory_one_team_lead`).
 */
async function write_members(
	client: Queryable,
	workspace_id: string,
	factory_id: string,
	edit: TeamsEdit,
	team_ids: readonly string[],
) {
	await remove_members(client, factory_id, edit.removed ?? []);
	await client.query(
		`UPDATE factory_members SET role = 'member'
		 WHERE factory_id = $1 AND role = 'team_lead'`,
		[factory_id],
	);

	const team_of = (member: TeamsEditMember) =>
		member.role === 'lead'
			? null
			: (team_ids[member.team ?? 0] ?? team_ids[0] ?? null);

	const ordered = [
		...edit.members.filter((member) => member.role !== 'lead'),
		...edit.members.filter((member) => member.role === 'lead'),
	];

	for (const member of ordered) {
		if (member.agent_id !== null) {
			await client.query(
				`UPDATE factory_members SET role = $3, team_id = $4
				 WHERE factory_id = $1 AND agent_id = $2`,
				[factory_id, member.agent_id, member.role, team_of(member)],
			);

			if (member.fields)
				await rewrite_member(
					client,
					workspace_id,
					factory_id,
					member.agent_id,
					member.fields,
				);

			continue;
		}

		const agent_id = await insert_member_agent(client, workspace_id, {
			agent: member.agent,
			role: member.role,
			responsibilities: member.responsibilities,
			model_id: member.model_id,
			allowed_tools: member.allowed_tools,
		});

		await client.query(
			`INSERT INTO factory_members (workspace_id, factory_id, agent_id, role,
			   responsibilities, model_id, allowed_tools, team_id, sandbox_image)
			 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
			[
				workspace_id,
				factory_id,
				agent_id,
				member.role,
				member.responsibilities,
				member.model_id,
				[...member.allowed_tools],
				team_of(member),
				member.sandbox_image ?? null,
			],
		);
	}
}

/**
 * Writes an edit to a factory whose row the caller has locked, and
 * records the factory's next version: teams created, renamed,
 * reordered or removed (a removed team's rooms become rooms of the
 * leads), members removed, rewritten, given their roles and teams, and
 * created with their own agents, and the room settings; returns the
 * factory's new version number (null when nothing changed). Every member
 * of the factory must be in the edit or removed by it. Refused while
 * the factory is working or being fitted to its brief, except for the
 * change being applied (`applying`).
 */
export async function save_team(
	client: Queryable,
	workspace_id: string,
	factory_id: string,
	edit: TeamsEdit,
	{
		by,
		members_by = by,
		applying = null,
	}: {
		by?: ChangeAuthor;
		/** Who changed each member's agent, when not `by` (a restore). */
		members_by?: ChangeAuthor;
		applying?: string | null;
	},
) {
	await guard_factory_work(client, factory_id, applying);
	await check_fit(client, factory_id, edit);
	await record_baseline(client, workspace_id, {
		type: 'factory',
		id: factory_id,
	});

	const team_ids = await write_teams(
		client,
		workspace_id,
		factory_id,
		edit.teams,
	);

	await write_members(
		client,
		workspace_id,
		factory_id,
		edit,
		team_ids,
	);
	await client.query(
		'DELETE FROM factory_teams WHERE factory_id = $1 AND NOT (id = ANY($2::uuid[]))',
		[factory_id, team_ids],
	);

	if (edit.room)
		await client.query(
			`UPDATE factories SET conversation_prompt = $2, turn_limit = $3, listen = $4
			 WHERE id = $1`,
			[
				factory_id,
				edit.room.conversation_prompt,
				edit.room.turn_limit,
				edit.room.listen,
			],
		);

	return record_factory_versions(
		client,
		workspace_id,
		factory_id,
		by,
		members_by,
	);
}

/**
 * Saves a factory's teams and who is in them from the board, in one
 * workspace transaction (`save_team`); none is removed here. The edit
 * arrives checked (`team_plan_problems`); the database still holds one
 * factory lead, one lead per team and different team names. False when
 * there is no such factory.
 */
export function update_factory_teams(
	db: Db,
	workspace_id: string,
	factory_id: string,
	edit: TeamsEdit,
	by?: ChangeAuthor,
) {
	return db.with_workspace(workspace_id, async (client) => {
		const locked = await client.query(
			'SELECT 1 FROM factories WHERE id = $1 FOR UPDATE',
			[factory_id],
		);

		if (!locked.rowCount) return false;

		await save_team(client, workspace_id, factory_id, edit, { by });

		return true;
	});
}

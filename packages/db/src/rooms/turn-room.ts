import type { FactoryRole } from '@werkerai/domain';
import type { Db } from '../client/client.ts';

export type RoomMember = {
	agent_id: string;
	name: string;
	role: FactoryRole;
	/** Null only for the factory lead. */
	team_id: string | null;
	responsibilities: string;
	model_id: string;
};

export type RoomTeam = { id: string; name: string; purpose: string };

export type TurnRoom = {
	factory_name: string;
	thread_subject: string;
	/** The factory's own conversation prompt; null means the built-in. */
	conversation_prompt: string | null;
	self: {
		agent_id: string;
		name: string;
		role: FactoryRole;
		team_id: string | null;
	};
	/** The other members of the factory, whether or not they are in the room. */
	members: RoomMember[];
	/** The factory's teams in order; at least one. */
	teams: RoomTeam[];
	/** The team the room belongs to; null for the leads' room. */
	team_id: string | null;
	/** Agent IDs of the members in the room, this one included. */
	participants: string[];
	/** Whether members in the room who are not addressed read each message. */
	listen: boolean;
};

export type AskTarget = {
	agent_id: string;
	model_id: string;
	connection_id: string;
};

/** The room a factory turn runs in; null when the run is not a turn. */
export function factory_turn_room(
	db: Db,
	workspace_id: string,
	run_id: string,
): Promise<TurnRoom | null> {
	return db.with_workspace(workspace_id, async (client) => {
		const turn = await client.query<{
			factory_id: string;
			thread_id: string;
			agent_id: string;
			name: string;
			role: FactoryRole;
			member_team_id: string | null;
			factory_name: string;
			thread_subject: string;
			team_id: string | null;
			conversation_prompt: string | null;
			listen: boolean;
		}>(
			`SELECT t.factory_id, t.thread_id, t.agent_id, a.name, coalesce(m.role, 'member') AS role, m.team_id AS member_team_id,
			        f.name AS factory_name, th.subject AS thread_subject, th.team_id,
			        f.conversation_prompt, f.listen
			 FROM factory_turns t
			 JOIN factories f ON f.id = t.factory_id
			 JOIN factory_threads th ON th.id = t.thread_id
			 JOIN agents a ON a.id = t.agent_id
			 -- A member removed since the turn was queued is no one's lead.
			 LEFT JOIN factory_members m ON m.factory_id = t.factory_id AND m.agent_id = t.agent_id
			 WHERE t.run_id = $1`,
			[run_id],
		);

		const row = turn.rows[0];

		if (!row) return null;

		const members = await client.query<RoomMember>(
			`SELECT m.agent_id, a.name, m.role, m.team_id, m.responsibilities, m.model_id
			 FROM factory_members m JOIN agents a ON a.id = m.agent_id
			 WHERE m.factory_id = $1 AND m.agent_id <> $2 AND m.removed_at IS NULL
			 ORDER BY m.role, a.name, m.agent_id`,
			[row.factory_id, row.agent_id],
		);

		const teams = await client.query<RoomTeam>(
			`SELECT id, name, purpose FROM factory_teams
			 WHERE factory_id = $1 ORDER BY position, id`,
			[row.factory_id],
		);

		const participants = await client.query<{ agent_id: string }>(
			'SELECT agent_id FROM factory_thread_participants WHERE thread_id = $1',
			[row.thread_id],
		);

		return {
			factory_name: row.factory_name,
			thread_subject: row.thread_subject,
			conversation_prompt: row.conversation_prompt,
			self: {
				agent_id: row.agent_id,
				name: row.name,
				role: row.role,
				team_id: row.member_team_id,
			},
			members: members.rows,
			teams: teams.rows,
			team_id: row.team_id,
			participants: participants.rows.map((item) => item.agent_id),
			listen: row.listen,
		};
	});
}

/** Null means a non-factory run; a missing member fails closed. */
export function factory_run_allowed_tools(
	db: Db,
	workspace_id: string,
	run_id: string,
) {
	return db.with_workspace(workspace_id, async (client) => {
		const { rows } = await client.query<{
			allowed_tools: string[] | null;
		}>(
			`SELECT m.allowed_tools FROM factory_turns t
			 LEFT JOIN factory_members m ON m.workspace_id = t.workspace_id
			 AND m.factory_id = t.factory_id AND m.agent_id = t.agent_id
			 WHERE t.run_id = $1`,
			[run_id],
		);

		return rows.length ? (rows[0]!.allowed_tools ?? []) : null;
	});
}

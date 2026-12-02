import {
	factory_default_team_name,
	type AgentSnapshot,
	type ChangeAuthor,
	type FactorySnapshot,
	type MemberSettings,
	type StarterSnapshot,
} from '@werkerai/domain';
import { guard_factory_team_fit } from '../factories/work-guard.ts';
import { lock_agent, write_agent } from '../agents.ts';
import type { Db, Queryable } from '../client/client.ts';
import {
	save_team,
	type TeamsEdit,
	type TeamsEditMember,
} from '../teams/edit.ts';
import {
	record_agent_versions,
	record_baseline,
	record_version,
} from './record.ts';
import { read_snapshot } from './snapshots.ts';

/** What a restore did: the new version's number, or null when nothing differed. */
export type Restored = { version: number | null; name: string };

/** Sets a member's settings back; its role in the team is left as it is. */
async function write_member_settings(
	client: Queryable,
	member: { factory_id: string; agent_id: string },
	settings: MemberSettings,
) {
	await client.query(
		`UPDATE factory_members
		 SET responsibilities = $3, model_id = $4, allowed_tools = $5
		 WHERE factory_id = $1 AND agent_id = $2`,
		[
			member.factory_id,
			member.agent_id,
			settings.responsibilities,
			settings.model_id,
			settings.allowed_tools,
		],
	);
}

/**
 * Sets an agent back to a snapshot in one transaction, and records
 * that as its next version: its name, instructions and task, and, for
 * an agent still a member of the snapshot's factory, its settings
 * there. Refused while its team is working, as an edit is. Undefined
 * when the agent is gone.
 *
 * `by.reason` is the agent's version's reason. `linked_reason` is that
 * of the version each factory it is a member of gets: the factory
 * changed with its member, it was not itself restored.
 */
export function restore_agent(
	db: Db,
	workspace_id: string,
	agent_id: string,
	snapshot: AgentSnapshot,
	by: ChangeAuthor,
	linked_reason: string,
): Promise<Restored | undefined> {
	return db.with_workspace(workspace_id, async (client) => {
		const before = await lock_agent(client, agent_id);

		if (!before) return undefined;
		await record_baseline(client, workspace_id, {
			type: 'agent',
			id: agent_id,
		});
		await write_agent(client, agent_id, before, snapshot);

		if (snapshot.member)
			await write_member_settings(
				client,
				{ factory_id: snapshot.member.factory_id, agent_id },
				snapshot.member,
			);

		return {
			version: await record_agent_versions(
				client,
				workspace_id,
				agent_id,
				by,
				{ ...by, reason: linked_reason },
			),
			name: snapshot.name,
		};
	});
}

type Member = FactorySnapshot['members'][number];

/** What a restore sets back of a member: all but its role and team. */
const restored_part = ({
	role: _role,
	team: _team,
	...rest
}: Member) =>
	JSON.stringify(
		Object.fromEntries(
			Object.entries(rest).sort(([a], [b]) => a.localeCompare(b)),
		),
	);

/**
 * The snapshot's members still in the team as it is `now` whose texts
 * or settings differ from it. Their roles and teams, and members added
 * or removed since, are `restore_edit`'s.
 */
export function members_to_restore(
	now: FactorySnapshot | undefined,
	snapshot: FactorySnapshot,
) {
	return snapshot.members.filter((member) => {
		const current = now?.members.find(
			(candidate) => candidate.agent_id === member.agent_id,
		);

		return (
			current && restored_part(member) !== restored_part(current)
		);
	});
}

/**
 * The members restoring a factory to a snapshot would change, as the
 * factory is now; none when the factory is gone.
 */
export function list_members_to_restore(
	db: Db,
	workspace_id: string,
	factory_id: string,
	snapshot: FactorySnapshot,
) {
	return db.with_workspace(workspace_id, async (client) =>
		members_to_restore(
			await read_snapshot(client, {
				type: 'factory',
				id: factory_id,
			}),
			snapshot,
		),
	);
}

/** A factory as it is now, as a restore reads it. */
export type FactoryNow = {
	teams: readonly { id: string; name: string; purpose: string }[];
	/** Its members now, with the image each runs in (not in snapshots). */
	members: readonly {
		agent_id: string;
		sandbox_image: string | null;
	}[];
	snapshot: FactorySnapshot | undefined;
};

/**
 * The edit that sets a factory's teams and members back to a snapshot,
 * for `save_team`. Teams are matched to the factory's by name. A member
 * still in the factory gets its role and team back, and its texts and
 * settings when they differ; one added since is removed; one removed
 * since comes back as a new member with its own new agent, as an agent
 * that left a factory cannot rejoin it. A version saved before teams
 * is one team: the factory's first.
 */
export function restore_edit(
	snapshot: FactorySnapshot,
	now: FactoryNow,
): TeamsEdit {
	const teams = snapshot.teams ?? now.teams.slice(0, 1);

	const team_index = (name: string | undefined) =>
		Math.max(
			0,
			teams.findIndex(
				(team) => team.name.toLowerCase() === name?.toLowerCase(),
			),
		);

	const changed = new Set(
		members_to_restore(now.snapshot, snapshot).map(
			(member) => member.agent_id,
		),
	);

	const fields = (member: Member, sandbox_image: string | null) => ({
		agent: { name: member.name, instructions: member.instructions },
		responsibilities: member.responsibilities,
		model_id: member.model_id,
		allowed_tools: member.allowed_tools,
		sandbox_image,
	});

	return {
		teams: teams.map((team) => ({
			id:
				now.teams.find(
					(current) =>
						current.name.toLowerCase() === team.name.toLowerCase(),
				)?.id ?? null,
			name: team.name,
			purpose: team.purpose,
		})),
		members: snapshot.members.map((member) => {
			const current = now.members.find(
				(each) => each.agent_id === member.agent_id,
			);

			const team =
				member.role === 'lead' ? null : team_index(member.team);

			if (!current)
				return {
					agent_id: null,
					role: member.role,
					team: team ?? 0,
					...fields(member, null),
				};

			const kept: TeamsEditMember = {
				agent_id: member.agent_id,
				role: member.role,
				team,
			};

			if (changed.has(member.agent_id))
				kept.fields = fields(member, current.sandbox_image);

			return kept;
		}),
		removed: now.members.flatMap((member) =>
			snapshot.members.some(
				(each) => each.agent_id === member.agent_id,
			)
				? []
				: [member.agent_id],
		),
		room: {
			conversation_prompt: snapshot.conversation_prompt,
			turn_limit: snapshot.turn_limit,
			listen: snapshot.listen,
		},
	};
}

/**
 * Sets a factory back to a snapshot in one transaction, and records
 * that as its next version: its name and description, and through the
 * board's writer (`save_team`) its teams, room settings and members, as
 * `restore_edit` says. Refused while the team is working or being
 * fitted to its brief, as an edit is. Undefined when the factory is
 * gone.
 *
 * `by.reason` is the factory's version's reason. `linked_reason` is
 * that of the version each changed member's agent gets: the agent
 * changed with its factory, it was not itself restored.
 */
export function restore_factory(
	db: Db,
	workspace_id: string,
	factory_id: string,
	snapshot: FactorySnapshot,
	by: ChangeAuthor,
	linked_reason: string,
): Promise<Restored | undefined> {
	const entity = { type: 'factory', id: factory_id } as const;

	return db.with_workspace(workspace_id, async (client) => {
		const locked = await client.query(
			'SELECT 1 FROM factories WHERE id = $1 FOR UPDATE',
			[factory_id],
		);

		if (!locked.rowCount) return undefined;
		// Its name, brief and settings too: the fit reads the brief and
		// records the factory's next version when it writes the team.
		await guard_factory_team_fit(client, factory_id);
		await record_baseline(client, workspace_id, entity);

		const [teams, members, now] = await Promise.all([
			client.query<FactoryNow['teams'][number]>(
				'SELECT id, name, purpose FROM factory_teams WHERE factory_id = $1 ORDER BY position',
				[factory_id],
			),
			client.query<FactoryNow['members'][number]>(
				'SELECT agent_id, sandbox_image FROM factory_members WHERE factory_id = $1 AND removed_at IS NULL',
				[factory_id],
			),
			read_snapshot(client, entity),
		]);

		await client.query(
			'UPDATE factories SET name = $2, description = $3 WHERE id = $1',
			[factory_id, snapshot.name, snapshot.description],
		);

		return {
			version: await save_team(
				client,
				workspace_id,
				factory_id,
				restore_edit(snapshot, {
					teams: teams.rows,
					members: members.rows,
					snapshot: now,
				}),
				{ by, members_by: { ...by, reason: linked_reason } },
			),
			name: snapshot.name,
		};
	});
}

/**
 * Sets a starter back to a snapshot in one transaction, and records
 * that as its next version: its name, description, teams, members and
 * room settings (a version saved before teams is one team). Factories
 * made from it are not changed. Undefined when the
 * starter is gone.
 */
export function restore_starter(
	db: Db,
	workspace_id: string,
	starter_id: string,
	snapshot: StarterSnapshot,
	by: ChangeAuthor,
): Promise<Restored | undefined> {
	const entity = { type: 'factory_starter', id: starter_id } as const;

	return db.with_workspace(workspace_id, async (client) => {
		await record_baseline(client, workspace_id, entity);

		const result = await client.query(
			`UPDATE factory_starters SET name = $2, description = $3,
			        members = $4::jsonb, conversation_prompt = $5,
			        turn_limit = $6, listen = $7, teams = $8::jsonb,
			        updated_at = clock_timestamp()
			 WHERE id = $1`,
			[
				starter_id,
				snapshot.name,
				snapshot.description,
				JSON.stringify(snapshot.members),
				snapshot.conversation_prompt,
				snapshot.turn_limit,
				snapshot.listen,
				JSON.stringify(
					snapshot.teams?.length
						? snapshot.teams
						: [{ name: factory_default_team_name, purpose: '' }],
				),
			],
		);

		if (result.rowCount !== 1) return undefined;

		return {
			version: await record_version(client, workspace_id, entity, by),
			name: snapshot.name,
		};
	});
}

import {
	factory_default_team_name,
	type AgentSnapshot,
	type ChangeAuthor,
	type FactorySnapshot,
	type MemberSettings,
	type StarterSnapshot,
} from '@werkerai/domain';
import { guard_factory_team_setup } from '../agent-work-guard.ts';
import { lock_agent, write_agent } from '../agents.ts';
import type { Db, Queryable } from '../client.ts';
import {
	record_agent_versions,
	record_baseline,
	record_factory_versions,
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
	tenant_id: string,
	agent_id: string,
	snapshot: AgentSnapshot,
	by: ChangeAuthor,
	linked_reason: string,
): Promise<Restored | undefined> {
	return db.with_tenant(tenant_id, async (client) => {
		const before = await lock_agent(client, agent_id);

		if (!before) return undefined;
		await record_baseline(client, tenant_id, {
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
				tenant_id,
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
 * The snapshot's members a restore would change: those still in the
 * team as it is `now` that differ from it. A restore never changes a
 * member's role or team, nor the factory's teams (a factory keeps its
 * one lead and each team its lead; teams are changed by editing them),
 * and members are not added or removed.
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
	tenant_id: string,
	factory_id: string,
	snapshot: FactorySnapshot,
) {
	return db.with_tenant(tenant_id, async (client) =>
		members_to_restore(
			await read_snapshot(client, {
				type: 'factory',
				id: factory_id,
			}),
			snapshot,
		),
	);
}

/**
 * Sets a factory back to a snapshot in one transaction, and records
 * that as its next version: its name, description and room settings,
 * and each member still in the team (its agent's name and
 * instructions, and its settings). Members are not added or removed,
 * and the teams, and each member's role and team, stay as they are.
 * Refused while the team is being set up from its brief, and a change
 * to a member is refused while the team is working, as an edit is.
 * Undefined when the factory is gone.
 *
 * `by.reason` is the factory's version's reason. `linked_reason` is
 * that of the version each changed member's agent gets: the agent
 * changed with its factory, it was not itself restored.
 */
export function restore_factory(
	db: Db,
	tenant_id: string,
	factory_id: string,
	snapshot: FactorySnapshot,
	by: ChangeAuthor,
	linked_reason: string,
): Promise<Restored | undefined> {
	const entity = { type: 'factory', id: factory_id } as const;

	return db.with_tenant(tenant_id, async (client) => {
		const locked = await client.query(
			'SELECT 1 FROM factories WHERE id = $1 FOR UPDATE',
			[factory_id],
		);

		if (!locked.rowCount) return undefined;
		// Its name, brief and settings too: the setup reads the brief
		// and records the factory's next version when it writes the team.
		await guard_factory_team_setup(client, factory_id);
		await record_baseline(client, tenant_id, entity);

		const now = await read_snapshot(client, entity);

		for (const member of members_to_restore(now, snapshot)) {
			const before = await lock_agent(client, member.agent_id);

			if (!before) continue;
			await record_baseline(client, tenant_id, {
				type: 'agent',
				id: member.agent_id,
			});
			await write_agent(client, member.agent_id, before, member);
			await write_member_settings(
				client,
				{ factory_id, agent_id: member.agent_id },
				member,
			);
		}

		await client.query(
			`UPDATE factories SET name = $2, description = $3,
			        conversation_prompt = $4, turn_limit = $5, listen = $6
			 WHERE id = $1`,
			[
				factory_id,
				snapshot.name,
				snapshot.description,
				snapshot.conversation_prompt,
				snapshot.turn_limit,
				snapshot.listen,
			],
		);

		return {
			version: await record_factory_versions(
				client,
				tenant_id,
				factory_id,
				by,
				{ ...by, reason: linked_reason },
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
	tenant_id: string,
	starter_id: string,
	snapshot: StarterSnapshot,
	by: ChangeAuthor,
): Promise<Restored | undefined> {
	const entity = { type: 'factory_starter', id: starter_id } as const;

	return db.with_tenant(tenant_id, async (client) => {
		await record_baseline(client, tenant_id, entity);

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
			version: await record_version(client, tenant_id, entity, by),
			name: snapshot.name,
		};
	});
}

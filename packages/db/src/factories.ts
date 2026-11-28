import type {
	ChangeAuthor,
	Factory,
	FactoryInput,
	FactoryMemberInput,
	FactoryMessage,
	FactoryThread,
	FactoryTurn,
} from '@werkerai/domain';
import { factory_preset } from '@werkerai/domain';
import { guard_factory_member_work } from './agent-work-guard.ts';
import type { Db, Queryable } from './client.ts';
import { insert_teams } from './teams/insert.ts';
import {
	record_agent_versions,
	record_baseline,
	record_factory_versions,
	record_version,
} from './versions/record.ts';

/** Update only an existing member of this tenant's factory. */
export function update_factory_member(
	db: Db,
	tenant_id: string,
	factory_id: string,
	member_id: string,
	input: {
		responsibilities: string;
		model_id: string;
		allowed_tools: readonly string[];
		/** The member agent's own name and instructions, when edited too. */
		agent?: { name: string; instructions: string };
	},
	by?: ChangeAuthor,
) {
	return db.with_tenant(tenant_id, async (client) => {
		const member = await client.query<{
			agent_id: string;
			instructions: string;
		}>(
			`SELECT a.id AS agent_id, a.instructions FROM factory_members m
			 JOIN agents a ON a.id = m.agent_id AND a.tenant_id = m.tenant_id
			 WHERE m.tenant_id = $1 AND m.factory_id = $2 AND m.id = $3`,
			[tenant_id, factory_id, member_id],
		);

		if (!member.rows[0]) return false;

		await guard_factory_member_work(client, member.rows[0].agent_id);
		await record_baseline(client, tenant_id, {
			type: 'factory',
			id: factory_id,
		});
		await record_baseline(client, tenant_id, {
			type: 'agent',
			id: member.rows[0].agent_id,
		});

		if (input.agent) {
			await client.query(
				`UPDATE agents SET name = $2, instructions = $3, updated_at = now()
				 WHERE id = $1`,
				[
					member.rows[0].agent_id,
					input.agent.name,
					input.agent.instructions,
				],
			);

			// A procedure worked out for the old role may no longer fit.
			if (member.rows[0].instructions !== input.agent.instructions)
				await client.query(
					`UPDATE agent_equipment
					 SET status = 'stale', stale_reason = 'agent edited'
					 WHERE agent_id = $1 AND status = 'active'`,
					[member.rows[0].agent_id],
				);
		}

		const result = await client.query(
			`UPDATE factory_members SET responsibilities = $4, model_id = $5, allowed_tools = $6
			 WHERE tenant_id = $1 AND factory_id = $2 AND id = $3 RETURNING id`,
			[
				tenant_id,
				factory_id,
				member_id,
				input.responsibilities,
				input.model_id,
				input.allowed_tools,
			],
		);

		// The member's agent and, through it, the factory.
		await record_agent_versions(
			client,
			tenant_id,
			member.rows[0].agent_id,
			by,
		);

		return result.rows.length > 0;
	});
}

/**
 * Creates one member's own agent and returns its ID: written out in
 * full (a starter's member), from the role preset, or as a copy of a
 * saved agent with its active equipment.
 */
export async function insert_member_agent(
	client: Queryable,
	tenant_id: string,
	member: FactoryMemberInput,
) {
	if (member.agent) {
		const written = await client.query<{ id: string }>(
			`INSERT INTO agents (tenant_id, name, instructions, task)
			 VALUES ($1, $2, $3, '') RETURNING id`,
			[tenant_id, member.agent.name, member.agent.instructions],
		);

		return written.rows[0]!.id;
	}

	const preset = factory_preset(member.agent_id ?? '');

	if (preset && preset.role !== member.role)
		throw new TypeError('Preset does not match member role.');

	const copy = preset
		? await client.query<{ id: string }>(
				// The tenant's edited preset for this role, else the built-in.
				`INSERT INTO agents (tenant_id, name, instructions, task)
				 SELECT $1, coalesce(p.name, $2), coalesce(p.instructions, $3), ''
				 FROM (SELECT 1) builtin
				 LEFT JOIN factory_presets p ON p.tenant_id = $1 AND p.role = $4
				 RETURNING id`,
				[tenant_id, preset.name, preset.instructions, preset.role],
			)
		: await client.query<{ id: string }>(
				`INSERT INTO agents (tenant_id, name, instructions, task)
				 SELECT tenant_id, name, instructions, task FROM agents WHERE id = $1 AND tenant_id = $2 RETURNING id`,
				[member.agent_id, tenant_id],
			);

	if (!copy.rows[0]) throw new TypeError('No such agent template.');

	if (!preset)
		await client.query(
			`INSERT INTO agent_equipment (tenant_id, agent_id, procedure)
			 SELECT tenant_id, $2, procedure FROM agent_equipment
			 WHERE tenant_id = $1 AND agent_id = $3 AND status = 'active'`,
			[tenant_id, copy.rows[0].id, member.agent_id],
		);

	return copy.rows[0].id;
}

/**
 * Creates the team in one tenant transaction, each member with its own
 * agent. The members arrive resolved: this saves them as given.
 */
export function insert_factory(
	db: Db,
	tenant_id: string,
	input: FactoryInput,
	by?: ChangeAuthor,
) {
	return db.with_tenant(tenant_id, async (client) => {
		// With a chosen ID, saving it a second time changes nothing.
		const { rows } = await client.query<{ id: string }>(
			`INSERT INTO factories (id, tenant_id, name, description, starter_id, conversation_prompt, turn_limit, listen, brief)
			 VALUES (coalesce($8, gen_random_uuid()), $1, $2, $3, $4, $5, $6, $7, $9)
			 ON CONFLICT (id) DO NOTHING RETURNING id`,
			[
				tenant_id,
				input.name,
				input.description,
				input.starter_id ?? null,
				input.settings?.conversation_prompt ?? null,
				input.settings?.turn_limit ?? null,
				input.settings?.listen ?? true,
				input.id ?? null,
				input.brief ? JSON.stringify(input.brief) : null,
			],
		);

		const id = rows[0]?.id;

		if (!id) return input.id!;

		const team_ids = await insert_teams(client, tenant_id, id, input);

		for (const member of input.members) {
			const agent_id = await insert_member_agent(
				client,
				tenant_id,
				member,
			);

			await client.query(
				`INSERT INTO factory_members (tenant_id, factory_id, agent_id, role, responsibilities, model_id, allowed_tools, team_id)
				 VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
				[
					tenant_id,
					id,
					agent_id,
					member.role,
					member.responsibilities,
					member.model_id,
					member.allowed_tools ?? [],
					member.role === 'lead'
						? null
						: (team_ids[member.team ?? 0] ?? team_ids[0]),
				],
			);
		}

		// Version 1 of the factory and of each member's agent.
		await record_factory_versions(client, tenant_id, id, by);

		return id;
	});
}

// The correlated member lookup uses the (factory_id, agent_id) index.
// Both reads return the same shape, from one tenant-scoped statement.
// Members: the factory lead, then each team's lead and members in the
// teams' order, each in the order it joined.
export const factory_select = `SELECT f.id, f.name, f.description, f.brief, f.conversation_prompt, f.turn_limit, f.listen, f.updated_at::text,
       CASE WHEN s.id IS NOT NULL THEN jsonb_build_object('id', s.id, 'name', s.name) END AS starter,
       COALESCE((SELECT jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'purpose', t.purpose, 'position', t.position)
                 ORDER BY t.position, t.id)
                 FROM factory_teams t WHERE t.factory_id = f.id), '[]'::jsonb) AS teams,
       COALESCE((SELECT jsonb_agg(to_jsonb(team) - 'team_position' ORDER BY team.role <> 'lead', team.team_position, team.role <> 'team_lead', team.id) FROM (
           SELECT m.id, m.agent_id, a.name, a.instructions, m.role, m.team_id, m.responsibilities, m.model_id, m.allowed_tools, m.sandbox_image,
                  t.position AS team_position
           FROM factory_members m JOIN agents a ON a.id = m.agent_id AND a.tenant_id = m.tenant_id
           LEFT JOIN factory_teams t ON t.id = m.team_id
           WHERE m.factory_id = f.id AND m.removed_at IS NULL
       ) team), '[]'::jsonb) AS members,
       COALESCE((SELECT jsonb_agg(jsonb_build_object('id', m.id, 'agent_id', m.agent_id, 'name', a.name, 'instructions', a.instructions,
                   'role', m.role, 'team_id', m.team_id, 'responsibilities', m.responsibilities, 'model_id', m.model_id,
                   'allowed_tools', m.allowed_tools, 'sandbox_image', m.sandbox_image) ORDER BY m.removed_at, m.id)
                 FROM factory_members m JOIN agents a ON a.id = m.agent_id AND a.tenant_id = m.tenant_id
                 WHERE m.factory_id = f.id AND m.removed_at IS NOT NULL), '[]'::jsonb) AS former_members
 FROM factories f LEFT JOIN factory_starters s ON s.id = f.starter_id`;

export function list_factories(
	db: Db,
	tenant_id: string,
): Promise<Factory[]> {
	return db.with_tenant(tenant_id, async (client) => {
		const { rows } = await client.query<Factory>(
			`${factory_select} ORDER BY f.created_at, f.id`,
		);

		return rows;
	});
}

export function get_factory(
	db: Db,
	tenant_id: string,
	factory_id: string,
) {
	return db.with_tenant(tenant_id, async (client) => {
		const { rows } = await client.query<Factory>(
			`${factory_select} WHERE f.id = $1`,
			[factory_id],
		);

		return rows.at(0);
	});
}

/**
 * Opens a room. `team_id` is the team it belongs to; null opens a room
 * of the leads. Without it the room is the factory's first team's.
 */
export function insert_factory_thread(
	db: Db,
	tenant_id: string,
	factory_id: string,
	subject: string,
	team_id?: string | null,
) {
	return db.with_tenant(tenant_id, async (client) => {
		const { rows } = await client.query<{ id: string }>(
			`INSERT INTO factory_threads (tenant_id, factory_id, subject, team_id)
			 SELECT $1, f.id, $3, CASE WHEN $4::boolean THEN $5::uuid ELSE (
			   SELECT t.id FROM factory_teams t WHERE t.factory_id = f.id ORDER BY t.position, t.id LIMIT 1) END
			 FROM factories f WHERE f.id = $2 RETURNING id`,
			[
				tenant_id,
				factory_id,
				subject,
				team_id !== undefined,
				team_id ?? null,
			],
		);

		return rows[0]?.id;
	});
}

export function archive_factory_thread(
	db: Db,
	tenant_id: string,
	factory_id: string,
	thread_id: string,
) {
	return db.with_tenant(tenant_id, async (client) => {
		const result = await client.query(
			`UPDATE factory_threads SET status = 'archived'
			 WHERE tenant_id = $1 AND factory_id = $2 AND id = $3 AND status = 'open'`,
			[tenant_id, factory_id, thread_id],
		);

		if (result.rowCount === 1)
			await client.query(
				"SELECT pg_notify('factory_messages_changed', $1)",
				[thread_id],
			);

		return result.rowCount === 1;
	});
}

export function list_factory_messages(
	db: Db,
	tenant_id: string,
	factory_id: string,
	thread_id: string,
) {
	return db.with_tenant(tenant_id, async (client) => {
		const { rows } = await client.query<FactoryMessage>(
			`SELECT m.id, m.thread_id, m.author, m.author_agent_id, m.recipients, m.content, m.run_id, m.created_at::text,
			 -- Files belong to the turn; show them on its report, not on what it asked.
			 CASE WHEN EXISTS (SELECT 1 FROM factory_asks a WHERE a.message_id = m.id) THEN '[]'::jsonb
			 ELSE COALESCE((SELECT jsonb_agg(jsonb_build_object('id', f.id, 'name', f.name, 'run_id', f.run_id) ORDER BY f.created_at, f.id)
			                FROM step_files f WHERE f.run_id = m.run_id), '[]'::jsonb) END AS artifacts,
			 -- The room this message's turn opened, shown on what it reported here.
			 (SELECT jsonb_build_object('id', th.id, 'subject', th.subject)
			  FROM factory_asks a JOIN factory_messages am ON am.id = a.message_id
			  JOIN factory_threads th ON th.id = am.thread_id
			  WHERE a.run_id = m.run_id AND am.thread_id <> m.thread_id) AS opened_room
			 FROM factory_messages m
			 WHERE m.factory_id = $1 AND m.thread_id = $2 ORDER BY m.created_at, m.id`,
			[factory_id, thread_id],
		);

		return rows;
	});
}

/** Every turn taken in a room, oldest first, with its run's state. */
export function list_factory_turns(
	db: Db,
	tenant_id: string,
	factory_id: string,
	thread_id: string,
) {
	return db.with_tenant(tenant_id, async (client) => {
		const { rows } = await client.query<FactoryTurn>(
			`SELECT t.run_id, t.agent_id, t.message_id, t.parent_run_id, t.continues_run_id,
			        t.listening, r.status, r.started_at::text, r.pause->>'needs' AS needs, r.resumes
			 FROM factory_turns t JOIN runs r ON r.id = t.run_id
			 WHERE t.factory_id = $1 AND t.thread_id = $2 ORDER BY r.queued_at, t.run_id`,
			[factory_id, thread_id],
		);

		return rows;
	});
}

/** The members in a room, by agent ID. */
export function list_factory_thread_participants(
	db: Db,
	tenant_id: string,
	factory_id: string,
	thread_id: string,
) {
	return db.with_tenant(tenant_id, async (client) => {
		const { rows } = await client.query<{ agent_id: string }>(
			`SELECT agent_id FROM factory_thread_participants
			 WHERE factory_id = $1 AND thread_id = $2 ORDER BY agent_id`,
			[factory_id, thread_id],
		);

		return rows.map((row) => row.agent_id);
	});
}

/** The room a room was opened from by one of its members, if it was. */
export function factory_thread_origin(
	db: Db,
	tenant_id: string,
	factory_id: string,
	thread_id: string,
) {
	return db.with_tenant(tenant_id, async (client) => {
		const { rows } = await client.query<{
			id: string;
			subject: string;
		}>(
			`SELECT th.id, th.subject FROM factory_asks a
			 JOIN factory_messages am ON am.id = a.message_id
			 JOIN factory_turns t ON t.run_id = a.run_id
			 JOIN factory_threads th ON th.id = t.thread_id
			 WHERE am.factory_id = $1 AND am.thread_id = $2 AND t.thread_id <> am.thread_id
			 ORDER BY am.created_at LIMIT 1`,
			[factory_id, thread_id],
		);

		return rows[0] ?? null;
	});
}

/**
 * Sets how a factory's rooms run: the conversation prompt and turn
 * limit (null restores the built-in) and whether members read
 * messages that do not address them.
 */
export function update_factory_settings(
	db: Db,
	tenant_id: string,
	factory_id: string,
	settings: {
		conversation_prompt: string | null;
		turn_limit: number | null;
		listen: boolean;
	},
	by?: ChangeAuthor,
) {
	const entity = { type: 'factory', id: factory_id } as const;

	return db.with_tenant(tenant_id, async (client) => {
		await record_baseline(client, tenant_id, entity);

		const result = await client.query(
			`UPDATE factories SET conversation_prompt = $3, turn_limit = $4, listen = $5
			 WHERE tenant_id = $1 AND id = $2`,
			[
				tenant_id,
				factory_id,
				settings.conversation_prompt,
				settings.turn_limit,
				settings.listen,
			],
		);

		await record_version(client, tenant_id, entity, by);

		return result.rowCount === 1;
	});
}

/** Renames a factory and records its next version; false when there is none. */
export function rename_factory(
	db: Db,
	tenant_id: string,
	factory_id: string,
	input: { name: string; description: string },
	by?: ChangeAuthor,
) {
	const entity = { type: 'factory', id: factory_id } as const;

	return db.with_tenant(tenant_id, async (client) => {
		await record_baseline(client, tenant_id, entity);

		const result = await client.query(
			'UPDATE factories SET name = $3, description = $4 WHERE tenant_id = $1 AND id = $2',
			[tenant_id, factory_id, input.name, input.description],
		);

		if (result.rowCount !== 1) return false;

		await record_version(client, tenant_id, entity, by);

		return true;
	});
}

export function list_factory_threads(
	db: Db,
	tenant_id: string,
	factory_id: string,
) {
	return db.with_tenant(tenant_id, async (client) => {
		const { rows } = await client.query<FactoryThread>(
			`SELECT id, factory_id, subject, status, team_id, created_at::text FROM factory_threads
			 WHERE factory_id = $1 ORDER BY created_at, id`,
			[factory_id],
		);

		return rows;
	});
}

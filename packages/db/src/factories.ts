import type {
	Factory,
	FactoryInput,
	FactoryMember,
	FactoryMessage,
	FactoryThread,
	FactoryTurn,
} from '@werkerai/domain';
import { factory_preset } from '@werkerai/domain';
import { guard_factory_member_work } from './agent-work-guard.ts';
import type { Db } from './client.ts';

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

		return result.rows.length > 0;
	});
}

/** Copies each template and creates the team in one tenant transaction. */
export function insert_factory(
	db: Db,
	tenant_id: string,
	input: FactoryInput,
) {
	return db.with_tenant(tenant_id, async (client) => {
		const { rows } = await client.query<{ id: string }>(
			'INSERT INTO factories (tenant_id, name, description) VALUES ($1, $2, $3) RETURNING id',
			[tenant_id, input.name, input.description],
		);

		const id = rows[0]!.id;

		for (const member of input.members) {
			const preset = factory_preset(member.agent_id);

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
						[
							tenant_id,
							preset.name,
							preset.instructions,
							preset.role,
						],
					)
				: await client.query<{ id: string }>(
						`INSERT INTO agents (tenant_id, name, instructions, task)
						 SELECT tenant_id, name, instructions, task FROM agents WHERE id = $1 AND tenant_id = $2 RETURNING id`,
						[member.agent_id, tenant_id],
					);

			if (!copy.rows[0])
				throw new TypeError('No such agent template.');

			if (!preset)
				await client.query(
					`INSERT INTO agent_equipment (tenant_id, agent_id, procedure)
				 SELECT tenant_id, $2, procedure FROM agent_equipment
				 WHERE tenant_id = $1 AND agent_id = $3 AND status = 'active'`,
					[tenant_id, copy.rows[0].id, member.agent_id],
				);

			await client.query(
				`INSERT INTO factory_members (tenant_id, factory_id, agent_id, role, responsibilities, model_id, allowed_tools)
				 VALUES ($1, $2, $3, $4, $5, $6, $7)`,
				[
					tenant_id,
					id,
					copy.rows[0].id,
					member.role,
					member.responsibilities,
					member.model_id,
					member.allowed_tools ?? [],
				],
			);
		}

		return id;
	});
}

export function list_factories(
	db: Db,
	tenant_id: string,
): Promise<Factory[]> {
	return db.with_tenant(tenant_id, async (client) => {
		const { rows } = await client.query<{
			id: string;
			name: string;
			description: string;
			conversation_prompt: string | null;
			turn_limit: number | null;
			listen: boolean;
		}>(
			'SELECT id, name, description, conversation_prompt, turn_limit, listen FROM factories ORDER BY created_at, id',
		);

		const members = await client.query<
			FactoryMember & { factory_id: string }
		>(
			`SELECT m.factory_id, m.id, m.agent_id, a.name, a.instructions, m.role, m.responsibilities, m.model_id, m.allowed_tools
			 FROM factory_members m JOIN agents a ON a.id = m.agent_id AND a.tenant_id = m.tenant_id
			 ORDER BY m.role, m.id`,
		);

		return rows.map((row) => ({
			...row,
			members: members.rows
				.filter((m) => m.factory_id === row.id)
				.map(({ factory_id: _factory_id, ...member }) => member),
		}));
	});
}

export async function get_factory(
	db: Db,
	tenant_id: string,
	factory_id: string,
) {
	return (await list_factories(db, tenant_id)).find(
		(factory) => factory.id === factory_id,
	);
}

export function insert_factory_thread(
	db: Db,
	tenant_id: string,
	factory_id: string,
	subject: string,
) {
	return db.with_tenant(tenant_id, async (client) => {
		const { rows } = await client.query<{ id: string }>(
			`INSERT INTO factory_threads (tenant_id, factory_id, subject)
			 SELECT $1, id, $3 FROM factories WHERE id = $2 RETURNING id`,
			[tenant_id, factory_id, subject],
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
			                FROM run_files f WHERE f.run_id = m.run_id), '[]'::jsonb) END AS artifacts,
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
			`SELECT t.run_id, t.agent_id, t.message_id, t.parent_run_id, t.listening, r.status,
			        r.pause->>'needs' AS needs, r.resumes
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
) {
	return db.with_tenant(tenant_id, async (client) => {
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

		return result.rowCount === 1;
	});
}

export function list_factory_threads(
	db: Db,
	tenant_id: string,
	factory_id: string,
) {
	return db.with_tenant(tenant_id, async (client) => {
		const { rows } = await client.query<FactoryThread>(
			`SELECT id, factory_id, subject, status, created_at::text FROM factory_threads
			 WHERE factory_id = $1 ORDER BY created_at, id`,
			[factory_id],
		);

		return rows;
	});
}

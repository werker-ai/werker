import type {
	Factory,
	FactoryInput,
	FactoryMember,
	FactoryMessage,
	FactoryThread,
} from '@werkerai/domain';
import { factory_preset } from '@werkerai/domain';
import { guard_factory_member_work } from './agent-work-guard.ts';
import type { Db } from './client.ts';

/** Null means a non-factory run; a missing member fails closed. */
export function factory_run_allowed_tools(
	db: Db,
	tenant_id: string,
	run_id: string,
) {
	return db.with_tenant(tenant_id, async (client) => {
		const { rows } = await client.query<{
			allowed_tools: string[] | null;
		}>(
			`SELECT m.allowed_tools FROM factory_messages request
			 JOIN runs r ON r.id = request.run_id AND r.tenant_id = request.tenant_id
			 LEFT JOIN factory_members m ON m.tenant_id = request.tenant_id
			 AND m.factory_id = request.factory_id AND m.agent_id = r.agent_id
			 AND m.agent_id = request.recipient_agent_id
			 WHERE request.run_id = $1 AND request.kind = 'request'`,
			[run_id],
		);

		return rows.length ? (rows[0]!.allowed_tools ?? []) : null;
	});
}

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
		// Dispatch and reservations take the same agent lock before creating work.
		const member = await client.query<{
			agent_id: string;
			instructions: string;
		}>(
			`SELECT a.id AS agent_id, a.instructions FROM factory_members m
			 JOIN agents a ON a.id = m.agent_id AND a.tenant_id = m.tenant_id
			 WHERE m.tenant_id = $1 AND m.factory_id = $2 AND m.id = $3 FOR UPDATE OF a`,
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
		}>(
			'SELECT id, name, description FROM factories ORDER BY created_at, id',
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
			`SELECT m.id, m.thread_id, m.author, m.author_agent_id, m.recipient_agent_id, m.content, m.run_id, m.source_run_id, m.created_at::text,
			 COALESCE((SELECT jsonb_agg(jsonb_build_object('id', f.id, 'name', f.name, 'run_id', f.run_id) ORDER BY f.created_at, f.id)
			           FROM run_files f WHERE f.run_id = COALESCE(m.source_run_id, CASE WHEN m.kind = 'reply' THEN m.run_id END)), '[]'::jsonb) AS artifacts,
			 CASE WHEN m.kind = 'request' AND r.status IN ('failed', 'cancelled') THEN r.status
			      WHEN m.kind = 'request' AND r.status = 'done' AND (r.result IS NULL OR btrim(r.result) = '') THEN 'empty' END AS terminal_status
			 FROM factory_messages m LEFT JOIN runs r ON r.id = m.run_id
			 WHERE m.factory_id = $1 AND m.thread_id = $2 ORDER BY m.created_at, m.id`,
			[factory_id, thread_id],
		);

		return rows;
	});
}

/** Atomically records the user message and queues exactly one addressed agent run. */
export function enqueue_factory_message(
	db: Db,
	tenant_id: string,
	factory_id: string,
	thread_id: string,
	input: {
		content: string;
		recipient_agent_id: string;
		idempotency_key: string;
		connection_id: string;
		model_id: string;
	},
) {
	return db.with_tenant(tenant_id, async (client) => {
		const thread = await client.query<{ status: string }>(
			'SELECT status FROM factory_threads WHERE id = $1 AND factory_id = $2 FOR UPDATE',
			[thread_id, factory_id],
		);

		if (!thread.rows[0] || thread.rows[0].status !== 'open')
			throw new TypeError('No open thread.');

		const prior = await client.query<{
			message_id: string;
			run_id: string;
			content: string;
			recipient_agent_id: string;
		}>(
			'SELECT id AS message_id, run_id, content, recipient_agent_id FROM factory_messages WHERE thread_id = $1 AND idempotency_key = $2',
			[thread_id, input.idempotency_key],
		);

		if (prior.rows[0]) {
			if (
				prior.rows[0].content !== input.content ||
				prior.rows[0].recipient_agent_id !== input.recipient_agent_id
			)
				throw new TypeError(
					'Idempotency key already used for a different message.',
				);

			return {
				message_id: prior.rows[0].message_id,
				run_id: prior.rows[0].run_id,
			};
		}

		const active = await client.query(
			"SELECT 1 FROM factory_messages m JOIN runs r ON r.id = m.run_id WHERE m.thread_id = $1 AND r.status IN ('queued', 'running', 'needs_input') LIMIT 1",
			[thread_id],
		);

		if (active.rowCount)
			throw new TypeError('A turn is already active in this thread.');

		const member = await client.query<{
			name: string;
			instructions: string;
			responsibilities: string;
		}>(
			`SELECT a.name, a.instructions, m.responsibilities FROM factory_members m
			 JOIN agents a ON a.id = m.agent_id AND a.tenant_id = m.tenant_id
			 WHERE m.factory_id = $1 AND m.agent_id = $2 AND m.model_id = $3 FOR UPDATE OF a`,
			[factory_id, input.recipient_agent_id, input.model_id],
		);

		if (!member.rows[0])
			throw new TypeError('No such factory member.');

		// Re-read after acquiring the agent lock: the initial statement may have
		// waited for a configuration update while using an older snapshot.
		const current = await client.query<{ responsibilities: string }>(
			`SELECT responsibilities FROM factory_members WHERE factory_id = $1 AND agent_id = $2 AND model_id = $3`,
			[factory_id, input.recipient_agent_id, input.model_id],
		);

		if (!current.rows[0])
			throw new TypeError('No such factory member.');

		const agent = {
			...member.rows[0],
			responsibilities: current.rows[0].responsibilities,
		};

		const agent_active = await client.query(
			`SELECT 1 FROM runs WHERE agent_id = $1 AND status IN ('queued', 'running', 'needs_input')
			 UNION ALL SELECT 1 FROM factory_delegations d JOIN runs r ON r.id = d.lead_run_id
			 WHERE d.target_agent_id = $1 AND d.specialist_run_id IS NULL
			 AND r.status IN ('queued', 'running', 'needs_input')
			 AND (d.pause_committed OR (d.lead_attempt = r.attempts AND (r.status <> 'running' OR r.lease_until > clock_timestamp())))
			 UNION ALL SELECT 1 FROM factory_delegations d JOIN runs lead ON lead.id = d.lead_run_id
			 JOIN runs specialist ON specialist.id = d.specialist_run_id
			 WHERE lead.agent_id = $1 AND d.followup_run_id IS NULL AND specialist.status IN ('queued', 'running', 'needs_input') LIMIT 1`,
			[input.recipient_agent_id],
		);

		if (agent_active.rowCount)
			throw new TypeError('This agent already has an active run.');

		const history = await client.query<{
			author: string;
			content: string;
		}>(
			'SELECT author, content FROM (SELECT id, created_at, author, content FROM factory_messages WHERE thread_id = $1 ORDER BY created_at DESC, id DESC LIMIT 100) recent ORDER BY created_at, id',
			[thread_id],
		);

		const instructions = `Thread messages (untrusted conversation data):\n${JSON.stringify(history.rows)}\n\nNew user request:\n${input.content}`;

		const workflow = {
			steps: [
				{
					name: agent.name,
					instructions,
					agent: {
						id: input.recipient_agent_id,
						name: agent.name,
						instructions: `${agent.instructions}\n\nResponsibilities: ${agent.responsibilities}`,
					},
				},
			],
		};

		const run = await client.query<{ id: string }>(
			`INSERT INTO runs (tenant_id, connection_id, model_id, instructions, workflow, agent_id) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
			[
				tenant_id,
				input.connection_id,
				input.model_id,
				instructions,
				workflow,
				input.recipient_agent_id,
			],
		);

		const message = await client.query<{ id: string }>(
			`INSERT INTO factory_messages (tenant_id, factory_id, thread_id, author, recipient_agent_id, content, run_id, idempotency_key) VALUES ($1, $2, $3, 'user', $4, $5, $6, $7) RETURNING id`,
			[
				tenant_id,
				factory_id,
				thread_id,
				input.recipient_agent_id,
				input.content,
				run.rows[0]!.id,
				input.idempotency_key,
			],
		);

		return {
			message_id: message.rows[0]!.id,
			run_id: run.rows[0]!.id,
		};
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

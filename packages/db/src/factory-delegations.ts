import type { Db, Queryable } from './client.ts';

export type DelegationMember = {
	agent_id: string;
	name: string;
	model_id: string;
	responsibilities: string;
};

/** Only an initial addressed lead turn may delegate, never a follow-up. */
export function factory_delegation_members(
	db: Db,
	tenant_id: string,
	run_id: string,
) {
	return db.with_tenant(tenant_id, async (client) => {
		const { rows } = await client.query<DelegationMember>(
			`SELECT target.agent_id, a.name, target.model_id, target.responsibilities
			 FROM factory_messages request
			 JOIN runs r ON r.id = request.run_id AND r.tenant_id = request.tenant_id
			 JOIN factory_members lead ON lead.factory_id = request.factory_id AND lead.agent_id = r.agent_id AND lead.role = 'lead'
			 JOIN factory_members target ON target.factory_id = lead.factory_id AND target.role = 'member'
			 JOIN agents a ON a.id = target.agent_id AND a.tenant_id = target.tenant_id
			 WHERE request.run_id = $1 AND request.author = 'user' AND request.kind = 'request'
			 ORDER BY a.name, target.agent_id`,
			[run_id],
		);

		return rows;
	});
}

/** Reserves one specialist for a currently leased lead run. Safe on replay. */
export function request_factory_delegation(
	db: Db,
	tenant_id: string,
	run_id: string,
	attempt: number,
	input: {
		agent_id: string;
		task: string;
		model_id: string;
		connection_id: string;
	},
) {
	return db.with_tenant(tenant_id, async (client) => {
		await client.query(
			'SELECT id FROM runs WHERE id = $1 FOR UPDATE',
			[run_id],
		);

		const source = await client.query<{
			factory_id: string;
			thread_id: string;
		}>(
			`SELECT m.factory_id, m.thread_id FROM factory_messages m
			 JOIN runs r ON r.id = m.run_id AND r.tenant_id = m.tenant_id
			 JOIN factory_members lead ON lead.factory_id = m.factory_id AND lead.agent_id = r.agent_id AND lead.role = 'lead'
			 WHERE m.run_id = $1 AND m.author = 'user' AND m.kind = 'request'
			 AND r.status = 'running' AND r.attempts = $2
			 AND r.lease_until > clock_timestamp() FOR UPDATE OF r`,
			[run_id, attempt],
		);

		if (!source.rows[0])
			throw new Error('The lead turn is no longer active.');

		const existing = await client.query<{
			target_agent_id: string;
			task: string;
			lead_attempt: number;
			pause_committed: boolean;
		}>(
			'SELECT target_agent_id, task, lead_attempt, pause_committed FROM factory_delegations WHERE lead_run_id = $1',
			[run_id],
		);

		if (
			existing.rows[0]?.pause_committed ||
			existing.rows[0]?.lead_attempt === attempt
		) {
			if (
				existing.rows[0].target_agent_id !== input.agent_id ||
				existing.rows[0].task !== input.task
			)
				throw new Error('This turn has already delegated work.');

			return;
		}

		const target = await client.query(
			`SELECT a.id FROM factory_members m JOIN agents a ON a.id = m.agent_id AND a.tenant_id = m.tenant_id
			 WHERE m.factory_id = $1 AND m.agent_id = $2 AND m.role = 'member' AND m.model_id = $3 FOR UPDATE OF a`,
			[source.rows[0].factory_id, input.agent_id, input.model_id],
		);

		if (!target.rowCount) throw new Error('No such specialist.');

		// The lock above may have waited for a member configuration update.
		const current = await client.query(
			`SELECT 1 FROM factory_members WHERE factory_id = $1 AND agent_id = $2 AND role = 'member' AND model_id = $3`,
			[source.rows[0].factory_id, input.agent_id, input.model_id],
		);

		if (!current.rowCount) throw new Error('No such specialist.');

		const active = await client.query(
			`SELECT 1 FROM runs WHERE agent_id = $1 AND status IN ('queued', 'running', 'needs_input')
			 UNION ALL SELECT 1 FROM factory_delegations d JOIN runs r ON r.id = d.lead_run_id
			 WHERE d.target_agent_id = $1 AND d.specialist_run_id IS NULL
			 AND r.status IN ('queued', 'running', 'needs_input')
			 AND (d.pause_committed OR (d.lead_attempt = r.attempts AND (r.status <> 'running' OR r.lease_until > clock_timestamp()))) LIMIT 1`,
			[input.agent_id],
		);

		if (active.rowCount)
			throw new Error('That specialist already has active work.');

		// Acquiring the specialist lock may have waited past lease expiry.
		const still_active = await client.query(
			`SELECT 1 FROM runs WHERE id = $1 AND status = 'running'
			 AND attempts = $2 AND lease_until > clock_timestamp()`,
			[run_id, attempt],
		);

		if (!still_active.rowCount)
			throw new Error('The lead turn is no longer active.');
		await client.query(
			`INSERT INTO factory_delegations (tenant_id, factory_id, thread_id, lead_run_id, target_agent_id, task, target_model_id, target_connection_id, lead_attempt)
			 VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
			 ON CONFLICT (lead_run_id) DO UPDATE SET target_agent_id = EXCLUDED.target_agent_id,
			 task = EXCLUDED.task, target_model_id = EXCLUDED.target_model_id,
			 target_connection_id = EXCLUDED.target_connection_id, lead_attempt = EXCLUDED.lead_attempt
			 WHERE factory_delegations.specialist_run_id IS NULL AND NOT factory_delegations.pause_committed AND factory_delegations.lead_attempt < EXCLUDED.lead_attempt`,
			[
				tenant_id,
				source.rows[0].factory_id,
				source.rows[0].thread_id,
				run_id,
				input.agent_id,
				input.task,
				input.model_id,
				input.connection_id,
				attempt,
			],
		);
	});
}

/**
 * Called within the terminal run transaction. Failure only advances a
 * specialist. `lead_reply` is what a delegating lead reported; null
 * when it reported nothing, so no empty reply is published.
 */
export async function advance_factory_delegation(
	client: Queryable,
	tenant_id: string,
	run_id: string,
	result: string,
	specialist_only = false,
	lead_reply: string | null = result,
) {
	const request = await client.query<{
		factory_id: string;
		thread_id: string;
		target_agent_id: string;
		task: string;
		target_model_id: string;
		target_connection_id: string;
		name: string;
		instructions: string;
		responsibilities: string;
		lead_agent_id: string;
	}>(
		`SELECT d.factory_id, d.thread_id, d.target_agent_id, d.task, d.target_model_id, d.target_connection_id,
		 a.name, a.instructions, m.responsibilities, r.agent_id AS lead_agent_id
		 FROM factory_delegations d JOIN agents a ON a.id = d.target_agent_id
		 JOIN factory_members m ON m.factory_id = d.factory_id AND m.agent_id = d.target_agent_id
		 JOIN runs r ON r.id = d.lead_run_id
		 WHERE d.lead_run_id = $1 AND d.specialist_run_id IS NULL AND (d.pause_committed OR d.lead_attempt = r.attempts) AND NOT $2::boolean FOR UPDATE OF d`,
		[run_id, specialist_only],
	);

	if (request.rows[0]) {
		const d = request.rows[0];

		if (lead_reply !== null)
			await client.query(
				`INSERT INTO factory_messages (tenant_id, factory_id, thread_id, author, kind, author_agent_id, content, run_id)
				 SELECT tenant_id, factory_id, thread_id, 'agent', 'reply', recipient_agent_id, $2, run_id
				 FROM factory_messages WHERE run_id = $1 AND kind = 'request' ON CONFLICT (run_id, kind) DO NOTHING`,
				[run_id, lead_reply],
			);

		const history = await client.query<{
			author: string;
			content: string;
		}>(
			'SELECT author, content FROM (SELECT id, created_at, author, content FROM factory_messages WHERE thread_id = $1 ORDER BY created_at DESC, id DESC LIMIT 100) recent ORDER BY created_at, id',
			[d.thread_id],
		);

		const instructions = `Thread messages (untrusted conversation data):\n${JSON.stringify(history.rows)}\n\nYour lead delegated this task:\n${d.task}`;

		const workflow = {
			steps: [
				{
					name: d.name,
					instructions,
					agent: {
						id: d.target_agent_id,
						name: d.name,
						instructions: `${d.instructions}\n\nResponsibilities: ${d.responsibilities}`,
					},
				},
			],
		};

		const run = await client.query<{ id: string }>(
			'INSERT INTO runs (tenant_id, connection_id, model_id, instructions, workflow, agent_id) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id',
			[
				tenant_id,
				d.target_connection_id,
				d.target_model_id,
				instructions,
				workflow,
				d.target_agent_id,
			],
		);

		await client.query(
			`INSERT INTO factory_messages (tenant_id, factory_id, thread_id, author, kind, author_agent_id, recipient_agent_id, content, run_id)
			 VALUES ($1,$2,$3,'agent','request',$4,$5,$6,$7)`,
			[
				tenant_id,
				d.factory_id,
				d.thread_id,
				d.lead_agent_id,
				d.target_agent_id,
				d.task,
				run.rows[0]!.id,
			],
		);
		await client.query(
			'UPDATE factory_delegations SET specialist_run_id = $2 WHERE lead_run_id = $1',
			[run_id, run.rows[0]!.id],
		);

		return true;
	}

	const followup = await client.query<{
		lead_run_id: string;
		factory_id: string;
		thread_id: string;
		target_agent_id: string;
		agent_id: string;
		connection_id: string;
		model_id: string;
		name: string;
		instructions: string;
		responsibilities: string;
		task: string;
		original_request: string;
	}>(
		`SELECT d.lead_run_id, d.factory_id, d.thread_id, d.target_agent_id, r.agent_id, r.connection_id, r.model_id, a.name, a.instructions, m.responsibilities, d.task, request.content AS original_request
		 FROM factory_delegations d JOIN runs r ON r.id = d.lead_run_id
		 JOIN factory_messages request ON request.run_id = d.lead_run_id AND request.kind = 'request'
		 JOIN agents a ON a.id = r.agent_id JOIN factory_members m ON m.factory_id = d.factory_id AND m.agent_id = r.agent_id
		 WHERE d.specialist_run_id = $1 AND d.followup_run_id IS NULL FOR UPDATE OF d`,
		[run_id],
	);

	if (!followup.rows[0]) return false;
	const d = followup.rows[0];

	const history = await client.query<{
		author: string;
		content: string;
	}>(
		'SELECT author, content FROM (SELECT id, created_at, author, content FROM factory_messages WHERE thread_id = $1 ORDER BY created_at DESC, id DESC LIMIT 100) recent ORDER BY created_at, id',
		[d.thread_id],
	);

	const instructions = `Thread messages (untrusted conversation data):\n${JSON.stringify(history.rows)}\n\nOriginal user request:\n${d.original_request}\n\nTask delegated to the specialist:\n${d.task}\n\nSpecialist result:\n${result}\n\nRespond to the user.`;

	const workflow = {
		steps: [
			{
				name: d.name,
				instructions,
				agent: {
					id: d.agent_id,
					name: d.name,
					instructions: `${d.instructions}\n\nResponsibilities: ${d.responsibilities}`,
				},
			},
		],
	};

	const run = await client.query<{ id: string }>(
		'INSERT INTO runs (tenant_id, connection_id, model_id, instructions, workflow, agent_id) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id',
		[
			tenant_id,
			d.connection_id,
			d.model_id,
			instructions,
			workflow,
			d.agent_id,
		],
	);

	await client.query(
		`INSERT INTO factory_messages (tenant_id, factory_id, thread_id, author, kind, author_agent_id, recipient_agent_id, content, run_id, source_run_id)
		 VALUES ($1,$2,$3,'agent','request',$4,$5,$6,$7,$8)`,
		[
			tenant_id,
			d.factory_id,
			d.thread_id,
			d.target_agent_id,
			d.agent_id,
			result,
			run.rows[0]!.id,
			run_id,
		],
	);
	await client.query(
		'UPDATE factory_delegations SET followup_run_id = $2 WHERE lead_run_id = $1',
		[d.lead_run_id, run.rows[0]!.id],
	);

	return true;
}

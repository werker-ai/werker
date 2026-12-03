import type {
	Agent,
	AgentEquipment,
	AgentSummary,
	ChangeAuthor,
	ItemRun,
	ListQuery,
} from '@werkerai/domain';
import type { Db, Queryable } from './client/client.ts';
import { guard_factory_member_work } from './factories/work-guard.ts';
import { read_list_page } from './list-page.ts';
import {
	record_agent_versions,
	record_baseline,
	record_version,
} from './versions/record.ts';

const agent_workflow_count = `(SELECT count(DISTINCT s.workflow_id)::int
	FROM workflow_steps s WHERE s.agent_id = a.id)`;

/**
 * One page of the workspace's saved agents, newest first unless sorted.
 * The search looks in an agent's name, instructions and task.
 */
export function list_agents_page(
	db: Db,
	workspace_id: string,
	query: ListQuery,
) {
	return db.with_workspace(workspace_id, (client) =>
		read_list_page<AgentSummary>(
			client,
			{
				select: `a.id, a.name, a.instructions, a.task,
				         a.created_at::text, a.updated_at::text,
				         ${agent_workflow_count} AS workflow_count`,
				from: 'agents a',
				where: 'a.archived_at IS NULL',
				search: ['a.name', 'a.instructions', 'a.task'],
				sorts: {
					name: 'lower(a.name)',
					workflows: agent_workflow_count,
					updated: 'a.updated_at',
				},
				order: 'a.created_at DESC, a.id',
			},
			query,
		),
	);
}

export function list_agents(db: Db, workspace_id: string) {
	return db.with_workspace(workspace_id, async (client) => {
		const { rows } = await client.query<AgentSummary>(
			`SELECT a.id, a.name, a.instructions, a.task, a.created_at::text,
			        a.updated_at::text,
			        (SELECT count(DISTINCT s.workflow_id)::int
			         FROM workflow_steps s WHERE s.agent_id = a.id)
			          AS workflow_count
			 FROM agents a WHERE a.archived_at IS NULL ORDER BY a.created_at DESC LIMIT 200`,
		);

		return rows;
	});
}

/** An agent and the saved workflows that use it; undefined if absent. */
export function get_agent(
	db: Db,
	workspace_id: string,
	agent_id: string,
) {
	return db.with_workspace(workspace_id, async (client) => {
		const { rows } = await client.query<Agent>(
			`SELECT id, name, instructions, task, created_at::text, updated_at::text,
			        plan->'brief' AS brief
			 FROM agents WHERE id = $1 AND archived_at IS NULL`,
			[agent_id],
		);

		const agent = rows[0];

		if (!agent) return undefined;

		const { rows: workflows } = await client.query<{
			id: string;
			name: string;
		}>(
			`SELECT DISTINCT w.id, w.name, w.created_at FROM workflows w
			 JOIN workflow_steps s ON s.workflow_id = w.id
			 WHERE s.agent_id = $1 AND w.archived_at IS NULL ORDER BY w.created_at DESC`,
			[agent_id],
		);

		const { rows: equipment } = await client.query<AgentEquipment>(
			`SELECT id, procedure, source_run_id, created_at::text
			 FROM agent_equipment
			 WHERE agent_id = $1 AND status = 'active'`,
			[agent_id],
		);

		return {
			...agent,
			equipment: equipment.at(0) ?? null,
			workflows: workflows.map(({ id, name }) => ({ id, name })),
			runs: (
				await client.query<ItemRun>(
					`SELECT id, status, model_id, instructions, attempts, queued_at::text,
				        started_at::text, finished_at::text,
				        0 AS steps_total, 0 AS steps_done,
				        false AS is_workflow, false AS is_generating, NULL::uuid AS workflow_id,
				        NULL::text AS workflow_name, agent_id, $2::text AS agent_name
				 FROM runs WHERE agent_id = $1 AND archived_at IS NULL
				 ORDER BY queued_at DESC LIMIT 20`,
					[agent_id, agent.name],
				)
			).rows,
		};
	});
}

type AgentChange = {
	name: string;
	instructions: string;
	task?: string;
};

/**
 * Locks an agent for a change inside the caller's transaction, and
 * refuses the change while its team is working. Returns its role and
 * task as they are; undefined if absent.
 */
export async function lock_agent(
	client: Queryable,
	agent_id: string,
) {
	const { rows } = await client.query<{
		instructions: string;
		task: string;
	}>(
		'SELECT instructions, task FROM agents WHERE id = $1 FOR UPDATE',
		[agent_id],
	);

	if (rows[0]) await guard_factory_member_work(client, agent_id);

	return rows[0];
}

/**
 * Changes a locked agent's name, instructions and (when given) task,
 * and sets its equipment aside when the role or task changed. The
 * caller records the version.
 */
export async function write_agent(
	client: Queryable,
	agent_id: string,
	before: { instructions: string; task: string },
	change: AgentChange,
) {
	await client.query(
		`UPDATE agents SET name = $2, instructions = $3,
		        task = coalesce($4, task), updated_at = now()
		 WHERE id = $1`,
		[agent_id, change.name, change.instructions, change.task ?? null],
	);

	// A procedure worked out for the old role or task may no longer
	// fit; the next run works it out again.
	if (
		before.instructions !== change.instructions ||
		(change.task !== undefined && before.task !== change.task)
	) {
		await client.query(
			`UPDATE agent_equipment
			 SET status = 'stale', stale_reason = 'agent edited'
			 WHERE agent_id = $1 AND status = 'active'`,
			[agent_id],
		);
	}
}

/**
 * Renames an agent or changes its instructions, and records the
 * version; false if absent.
 */
export function update_agent(
	db: Db,
	workspace_id: string,
	agent_id: string,
	change: AgentChange,
	by?: ChangeAuthor,
) {
	return db.with_workspace(workspace_id, async (client) => {
		const before = await lock_agent(client, agent_id);

		if (!before) return false;
		await record_baseline(client, workspace_id, {
			type: 'agent',
			id: agent_id,
		});
		await write_agent(client, agent_id, before, change);
		await record_agent_versions(client, workspace_id, agent_id, by);

		return true;
	});
}

/** The procedure an agent's runs are given, if it has one. */
export function load_agent_equipment(
	db: Db,
	workspace_id: string,
	agent_id: string,
) {
	return db.with_workspace(workspace_id, async (client) => {
		const { rows } = await client.query<{ procedure: string }>(
			`SELECT procedure FROM agent_equipment
			 WHERE agent_id = $1 AND status = 'active'`,
			[agent_id],
		);

		return rows[0]?.procedure ?? null;
	});
}

/**
 * Saves the procedure an agent worked out on a run as its equipment,
 * replacing the version before it. Nothing is saved for an agent that
 * no longer exists.
 */
export function save_agent_equipment(
	db: Db,
	workspace_id: string,
	equipment: { agent_id: string; procedure: string; run_id: string },
) {
	return db.with_workspace(workspace_id, async (client) => {
		const found = await client.query(
			'SELECT 1 FROM agents WHERE id = $1 FOR UPDATE',
			[equipment.agent_id],
		);

		if (!found.rowCount) return;
		await client.query(
			`UPDATE agent_equipment
			 SET status = 'stale', stale_reason = 'replaced by a later run'
			 WHERE agent_id = $1 AND status = 'active'`,
			[equipment.agent_id],
		);
		await client.query(
			`INSERT INTO agent_equipment
			   (agent_id, workspace_id, procedure, source_run_id)
			 VALUES ($1, $2, $3, $4)`,
			[
				equipment.agent_id,
				workspace_id,
				equipment.procedure,
				equipment.run_id,
			],
		);
	});
}

/** Sets an agent's equipment aside; false when it has none. */
export function discard_agent_equipment(
	db: Db,
	workspace_id: string,
	agent_id: string,
) {
	return db.with_workspace(workspace_id, async (client) => {
		const agent = await client.query(
			'SELECT 1 FROM agents WHERE id = $1 FOR UPDATE',
			[agent_id],
		);

		if (!agent.rowCount) return false;
		await guard_factory_member_work(client, agent_id);

		const result = await client.query(
			`UPDATE agent_equipment
			 SET status = 'stale', stale_reason = 'discarded'
			 WHERE agent_id = $1 AND status = 'active'`,
			[agent_id],
		);

		return result.rowCount === 1;
	});
}

/**
 * Saved agents by name with the start of their role, for the
 * generator. A factory's members are its own: they cannot be run or
 * scheduled outside it.
 */
export function list_agent_roles(db: Db, workspace_id: string) {
	return db.with_workspace(workspace_id, async (client) => {
		const { rows } = await client.query<{
			name: string;
			instructions: string;
		}>(
			`SELECT DISTINCT ON (lower(a.name)) a.name,
			        left(a.instructions, 240) AS instructions
			 FROM agents a
			 WHERE a.archived_at IS NULL AND NOT EXISTS (
			   SELECT 1 FROM factory_members m WHERE m.agent_id = a.id
			 )
			 ORDER BY lower(a.name), a.created_at LIMIT 40`,
		);

		return rows;
	});
}

/** A new agent, made by hand: its version 1. */
export function insert_agent(
	db: Db,
	workspace_id: string,
	agent: { name: string; instructions: string; task?: string },
	by?: ChangeAuthor,
) {
	return db.with_workspace(workspace_id, async (client) => {
		const { rows } = await client.query<Agent>(
			`INSERT INTO agents (workspace_id, name, instructions, task)
			 VALUES ($1, $2, $3, $4)
			 RETURNING id, name, instructions, task, created_at::text,
			           updated_at::text`,
			[
				workspace_id,
				agent.name,
				agent.instructions,
				agent.task ?? agent.instructions,
			],
		);

		await record_version(
			client,
			workspace_id,
			{ type: 'agent', id: rows[0]!.id },
			by,
		);

		return rows[0]!;
	});
}

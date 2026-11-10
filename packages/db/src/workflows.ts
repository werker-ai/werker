import type {
	Agent,
	AgentSummary,
	GeneratedWorkflow,
	RunSummary,
	SavedWorkflowStep,
	Workflow,
	WorkflowInput,
	WorkflowSummary,
} from '@werkerai/domain';
import type { Db, Queryable } from './client.ts';

/**
 * Saves what a run's generator defined: its agents, the workflow and
 * its steps, and on the run both the workflow's ID and a snapshot of
 * the steps to execute. Agent plans save one standalone agent instead
 * of a workflow. Replay returns the snapshot without replacing a
 * definition the user may have edited.
 */
export function save_generated_workflow(
	db: Db,
	tenant_id: string,
	run_id: string,
	generated: GeneratedWorkflow,
) {
	return db.with_tenant(tenant_id, async (client) => {
		const { rows: runs } = await client.query<{
			instructions: string;
			workflow: WorkflowInput | null;
			status: string;
		}>(
			'SELECT instructions, workflow, status FROM runs WHERE id = $1 FOR UPDATE',
			[run_id],
		);
		const run = runs[0];
		if (!run) throw new Error('Run not visible to its tenant');
		if (run.status !== 'running')
			throw new Error('Run is no longer running');
		// A replay must not replace a definition the user may have edited.
		if (run.workflow) return run.workflow;

		await client.query(
			'DELETE FROM workflows WHERE source_run_id = $1',
			[run_id],
		);
		await client.query(
			`DELETE FROM agents a WHERE a.source_run_id = $1
			 AND NOT EXISTS (
			   SELECT 1 FROM workflow_steps s WHERE s.agent_id = a.id
			 )`,
			[run_id],
		);

		const agent_ids = new Map<string, string>();
		for (const agent of generated.agents) {
			const { rows } = await client.query<{ id: string }>(
				`INSERT INTO agents (tenant_id, name, instructions, source_run_id, task)
				 VALUES ($1, $2, $3, $4, $5) RETURNING id`,
				[
					tenant_id,
					agent.name,
					agent.instructions,
					run_id,
					generated.steps.find(
						(step) =>
							step.agent.toLowerCase() === agent.name.toLowerCase(),
					)?.instructions ?? run.instructions,
				],
			);
			agent_ids.set(agent.name.toLowerCase(), rows[0]!.id);
		}
		const agents = new Map(
			generated.agents.map((agent) => [
				agent.name.toLowerCase(),
				agent,
			]),
		);
		const snapshot: WorkflowInput = {
			steps: generated.steps.map((step) => {
				const key = step.agent.toLowerCase();
				const agent = agents.get(key);
				const id = agent_ids.get(key);
				if (!agent || !id)
					throw new Error(`Step "${step.name}" has no agent`);
				return {
					name: step.name,
					instructions: step.instructions,
					agent: {
						id,
						name: agent.name,
						instructions: agent.instructions,
					},
				};
			}),
		};
		if (generated.kind === 'agent') {
			await client.query(
				'UPDATE runs SET workflow = $2, agent_id = $3, workflow_id = NULL WHERE id = $1',
				[run_id, snapshot, snapshot.steps[0]!.agent!.id],
			);
			return snapshot;
		}
		const { rows: created } = await client.query<{ id: string }>(
			`INSERT INTO workflows (tenant_id, name, description, source_run_id)
			 VALUES ($1, $2, $3, $4) RETURNING id`,
			[tenant_id, generated.name, run.instructions, run_id],
		);
		const workflow_id = created[0]!.id;
		for (const [position, step] of snapshot.steps.entries()) {
			await client.query(
				`INSERT INTO workflow_steps
				   (workflow_id, position, tenant_id, name, agent_id, instructions)
				 VALUES ($1, $2, $3, $4, $5, $6)`,
				[
					workflow_id,
					position,
					tenant_id,
					step.name,
					step.agent!.id,
					step.instructions,
				],
			);
		}
		await client.query(
			'UPDATE runs SET workflow = $2, workflow_id = $3 WHERE id = $1',
			[run_id, snapshot, workflow_id],
		);
		return snapshot;
	});
}

export function list_agents(db: Db, tenant_id: string) {
	return db.with_tenant(tenant_id, async (client) => {
		const { rows } = await client.query<AgentSummary>(
			`SELECT a.id, a.name, a.instructions, a.task, a.created_at::text,
			        a.updated_at::text,
			        (SELECT count(DISTINCT s.workflow_id)::int
			         FROM workflow_steps s WHERE s.agent_id = a.id)
			          AS workflow_count
			 FROM agents a ORDER BY a.created_at DESC LIMIT 200`,
		);
		return rows;
	});
}

/** An agent and the saved workflows that use it; undefined if absent. */
export function get_agent(
	db: Db,
	tenant_id: string,
	agent_id: string,
) {
	return db.with_tenant(tenant_id, async (client) => {
		const { rows } = await client.query<Agent>(
			`SELECT id, name, instructions, task, created_at::text, updated_at::text
			 FROM agents WHERE id = $1`,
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
			 WHERE s.agent_id = $1 ORDER BY w.created_at DESC`,
			[agent_id],
		);
		return {
			...agent,
			workflows: workflows.map(({ id, name }) => ({ id, name })),
			runs: (
				await client.query<RunSummary>(
					`SELECT id, status, instructions, attempts, queued_at::text,
				        false AS is_workflow, false AS is_generating, NULL::uuid AS workflow_id,
				        NULL::text AS workflow_name, agent_id, $2::text AS agent_name
				 FROM runs WHERE agent_id = $1 ORDER BY queued_at DESC LIMIT 20`,
					[agent_id, agent.name],
				)
			).rows,
		};
	});
}

/** Renames an agent or changes its instructions; false if absent. */
export function update_agent(
	db: Db,
	tenant_id: string,
	agent_id: string,
	change: { name: string; instructions: string; task?: string },
) {
	return db.with_tenant(tenant_id, async (client) => {
		const result = await client.query(
			`UPDATE agents SET name = $2, instructions = $3,
			        task = coalesce($4, task), updated_at = now()
			 WHERE id = $1`,
			[
				agent_id,
				change.name,
				change.instructions,
				change.task ?? null,
			],
		);
		return result.rowCount === 1;
	});
}

export function list_workflows(db: Db, tenant_id: string) {
	return db.with_tenant(tenant_id, async (client) => {
		const { rows } = await client.query<WorkflowSummary>(
			`SELECT w.id, w.name, w.description, w.created_at::text,
			        (SELECT count(*)::int FROM workflow_steps s
			         WHERE s.workflow_id = w.id) AS step_count,
			        (SELECT count(*)::int FROM runs r
			         WHERE r.workflow_id = w.id) AS run_count,
			        (SELECT max(r.queued_at)::text FROM runs r
			         WHERE r.workflow_id = w.id) AS last_run_at
			 FROM workflows w ORDER BY w.created_at DESC LIMIT 200`,
		);
		return rows;
	});
}

async function read_workflow(client: Queryable, workflow_id: string) {
	const { rows } = await client.query<Omit<Workflow, 'steps'>>(
		`SELECT id, name, description, source_run_id, created_at::text,
		        updated_at::text
		 FROM workflows WHERE id = $1`,
		[workflow_id],
	);
	const workflow = rows[0];
	if (!workflow) return undefined;
	const { rows: steps } = await client.query<
		SavedWorkflowStep & { agent_instructions: string }
	>(
		`SELECT s.name, s.instructions, s.agent_id, a.name AS agent_name,
		        a.instructions AS agent_instructions
		 FROM workflow_steps s JOIN agents a ON a.id = s.agent_id
		 WHERE s.workflow_id = $1 ORDER BY s.position`,
		[workflow_id],
	);
	return { ...workflow, steps };
}

/** A workflow, its steps and its latest runs; undefined if absent. */
export function get_workflow(
	db: Db,
	tenant_id: string,
	workflow_id: string,
) {
	return db.with_tenant(tenant_id, async (client) => {
		const workflow = await read_workflow(client, workflow_id);
		if (!workflow) return undefined;
		const { rows: runs } = await client.query<RunSummary>(
			`SELECT id, status, instructions, attempts, queued_at::text,
			        true AS is_workflow, false AS is_generating, workflow_id, $2::text AS workflow_name,
			        NULL::uuid AS agent_id, NULL::text AS agent_name
			 FROM runs WHERE workflow_id = $1
			 ORDER BY queued_at DESC LIMIT 20`,
			[workflow_id, workflow.name],
		);
		const result: Workflow & { runs: RunSummary[] } = {
			...workflow,
			steps: workflow.steps.map((step) => ({
				name: step.name,
				instructions: step.instructions,
				agent_id: step.agent_id,
				agent_name: step.agent_name,
			})),
			runs,
		};
		return result;
	});
}

/**
 * A saved workflow as a run snapshot: each step with its agent's
 * current name and instructions. Undefined if absent.
 */
export function workflow_snapshot(
	db: Db,
	tenant_id: string,
	workflow_id: string,
) {
	return db.with_tenant(tenant_id, async (client) => {
		const workflow = await read_workflow(client, workflow_id);
		if (!workflow) return undefined;
		const snapshot: WorkflowInput = {
			steps: workflow.steps.map((step) => ({
				name: step.name,
				instructions: step.instructions,
				agent: {
					id: step.agent_id,
					name: step.agent_name,
					instructions: step.agent_instructions,
				},
			})),
		};
		return {
			name: workflow.name,
			description: workflow.description,
			snapshot,
		};
	});
}

/** A new agent, made by hand. */
export function insert_agent(
	db: Db,
	tenant_id: string,
	agent: { name: string; instructions: string; task?: string },
) {
	return db.with_tenant(tenant_id, async (client) => {
		const { rows } = await client.query<Agent>(
			`INSERT INTO agents (tenant_id, name, instructions, task)
			 VALUES ($1, $2, $3, $4)
			 RETURNING id, name, instructions, task, created_at::text,
			           updated_at::text`,
			[
				tenant_id,
				agent.name,
				agent.instructions,
				agent.task ?? agent.instructions,
			],
		);
		return rows[0]!;
	});
}

/** A new workflow with no steps yet, made by hand. Returns its ID. */
export function insert_workflow(
	db: Db,
	tenant_id: string,
	workflow: { name: string; description: string },
) {
	return db.with_tenant(tenant_id, async (client) => {
		const { rows } = await client.query<{ id: string }>(
			`INSERT INTO workflows (tenant_id, name, description)
			 VALUES ($1, $2, $3) RETURNING id`,
			[tenant_id, workflow.name, workflow.description],
		);
		return rows[0]!.id;
	});
}

/**
 * Replaces a workflow's name, description and steps in one
 * transaction. Returns `missing` when the workflow is not in the
 * tenant, `unknown_agents` (the step indexes) when a step names an
 * agent the tenant does not have, else `saved`.
 */
export function replace_workflow(
	db: Db,
	tenant_id: string,
	workflow_id: string,
	workflow: {
		name: string;
		description: string;
		steps: readonly {
			name: string;
			agent_id: string;
			instructions: string;
		}[];
	},
) {
	return db
		.with_tenant(
			tenant_id,
			async (
				client,
			): Promise<
				| { status: 'saved' | 'missing' }
				| { status: 'unknown_agents'; steps: number[] }
			> => {
				const updated = await client.query(
					`UPDATE workflows SET name = $2, description = $3,
				        updated_at = now()
				 WHERE id = $1`,
					[workflow_id, workflow.name, workflow.description],
				);
				if (updated.rowCount !== 1) return { status: 'missing' };
				const agent_ids = [
					...new Set(workflow.steps.map((step) => step.agent_id)),
				];
				const { rows } = await client.query<{ id: string }>(
					'SELECT id FROM agents WHERE id = ANY($1::uuid[])',
					[agent_ids],
				);
				const known = new Set(rows.map((row) => row.id));
				const unknown = workflow.steps.flatMap((step, index) =>
					known.has(step.agent_id) ? [] : [index],
				);
				if (unknown.length) {
					// Leaves the workflow as it was.
					throw new UnknownAgents(unknown);
				}
				await client.query(
					'DELETE FROM workflow_steps WHERE workflow_id = $1',
					[workflow_id],
				);
				for (const [position, step] of workflow.steps.entries()) {
					await client.query(
						`INSERT INTO workflow_steps
					   (workflow_id, position, tenant_id, name, agent_id, instructions)
					 VALUES ($1, $2, $3, $4, $5, $6)`,
						[
							workflow_id,
							position,
							tenant_id,
							step.name,
							step.agent_id,
							step.instructions,
						],
					);
				}
				return { status: 'saved' };
			},
		)
		.catch((error: unknown) => {
			if (error instanceof UnknownAgents)
				return {
					status: 'unknown_agents' as const,
					steps: error.steps,
				};
			throw error;
		});
}

/** Thrown inside the transaction so it rolls back. */
class UnknownAgents extends Error {
	readonly steps: number[];
	constructor(steps: number[]) {
		super('Unknown agents');
		this.steps = steps;
	}
}

import type {
	Agent,
	AgentEquipment,
	AgentSummary,
	GeneratedWorkflow,
	ListQuery,
	PlanReport,
	RunSummary,
	SavedWorkflowStep,
	Workflow,
	WorkflowInput,
	WorkflowSummary,
} from '@werkerai/domain';
import { guard_factory_member_work } from './agent-work-guard.ts';
import type { Db, Queryable } from './client.ts';
import { read_list_page } from './list-page.ts';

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
	/**
	 * What the plan asked of the platform and how that stands. Its
	 * schedule is saved on the workflow or agent the plan creates, with
	 * the run's model, unless that item already has one.
	 */
	plan: PlanReport | null = null,
) {
	return db.with_tenant(tenant_id, async (client) => {
		const { rows: runs } = await client.query<{
			instructions: string;
			workflow: WorkflowInput | null;
			status: string;
			model_id: string;
		}>(
			'SELECT instructions, workflow, status, model_id FROM runs WHERE id = $1 FOR UPDATE',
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

		// An agent the tenant already has under this name is reused as it
		// is saved now: the generator was shown the saved agents and chose
		// it, and the user may have edited it since. Only new names are
		// saved as new agents.
		const { rows: existing } = await client.query<{
			id: string;
			name: string;
			instructions: string;
		}>(
			`SELECT DISTINCT ON (lower(a.name)) a.id, a.name, a.instructions
			 FROM agents a WHERE lower(a.name) = ANY($1::text[])
			 AND NOT EXISTS (
			   SELECT 1 FROM factory_members m WHERE m.agent_id = a.id
			 )
			 ORDER BY lower(a.name), a.created_at`,
			[generated.agents.map((agent) => agent.name.toLowerCase())],
		);

		const agents = new Map<
			string,
			{ id: string; name: string; instructions: string }
		>(existing.map((agent) => [agent.name.toLowerCase(), agent]));

		const reused = new Set(agents.keys());

		const schedule_for = async (
			target: { workflow_id: string } | { agent_id: string },
		) => {
			if (!plan?.schedule) return;

			// One schedule per saved item: an existing one is the user's
			// and is kept.
			await client.query(
				`INSERT INTO schedules
				   (tenant_id, workflow_id, agent_id, model_id, every,
				    minute, hour, weekday, time_zone, enabled)
				 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
				 ON CONFLICT DO NOTHING`,
				[
					tenant_id,
					'workflow_id' in target ? target.workflow_id : null,
					'agent_id' in target ? target.agent_id : null,
					run.model_id,
					plan.schedule.every,
					plan.schedule.minute,
					plan.schedule.hour,
					plan.schedule.weekday,
					plan.schedule.time_zone,
					plan.schedule.enabled,
				],
			);
		};

		for (const agent of generated.agents) {
			const key = agent.name.toLowerCase();

			if (agents.has(key)) continue;

			const { rows } = await client.query<{ id: string }>(
				`INSERT INTO agents (tenant_id, name, instructions, source_run_id, task)
				 VALUES ($1, $2, $3, $4, $5) RETURNING id`,
				[
					tenant_id,
					agent.name,
					agent.instructions,
					run_id,
					generated.steps.find(
						(step) => step.agent.toLowerCase() === key,
					)?.instructions ?? run.instructions,
				],
			);

			agents.set(key, { ...agent, id: rows[0]!.id });
		}

		const snapshot: WorkflowInput = {
			steps: generated.steps.map((step) => {
				const agent = agents.get(step.agent.toLowerCase());

				if (!agent)
					throw new Error(`Step "${step.name}" has no agent`);

				return {
					name: step.name,
					instructions: step.instructions,
					agent: {
						id: agent.id,
						name: agent.name,
						instructions: agent.instructions,
					},
				};
			}),
		};

		const first = snapshot.steps[0]!.agent!;
		const agent = { id: first.id!, name: first.name };

		// A schedule runs a saved agent's own task. A reused agent keeps
		// the task it was saved with, so repeating work that reuses one
		// is saved as a one-step workflow, which carries this task.
		const as_agent =
			generated.kind === 'agent' &&
			!(plan?.schedule && reused.has(agent.name.toLowerCase()));

		if (as_agent) {
			await client.query(
				'UPDATE runs SET workflow = $2, agent_id = $3, workflow_id = NULL, plan = $4 WHERE id = $1',
				[run_id, snapshot, agent.id, plan],
			);

			// The plan belongs to the agent it created, not one it reused.
			if (!reused.has(agent.name.toLowerCase())) {
				await client.query(
					'UPDATE agents SET plan = $2 WHERE id = $1',
					[agent.id, plan],
				);
				await schedule_for({ agent_id: agent.id });
			}

			return snapshot;
		}

		const { rows: created } = await client.query<{ id: string }>(
			`INSERT INTO workflows (tenant_id, name, description, source_run_id, plan)
			 VALUES ($1, $2, $3, $4, $5) RETURNING id`,
			[tenant_id, generated.name, run.instructions, run_id, plan],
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
			'UPDATE runs SET workflow = $2, workflow_id = $3, plan = $4 WHERE id = $1',
			[run_id, snapshot, workflow_id, plan],
		);
		await schedule_for({ workflow_id });

		return snapshot;
	});
}

const agent_workflow_count = `(SELECT count(DISTINCT s.workflow_id)::int
	FROM workflow_steps s WHERE s.agent_id = a.id)`;

/**
 * One page of the tenant's saved agents, newest first unless sorted.
 * The search looks in an agent's name, instructions and task.
 */
export function list_agents_page(
	db: Db,
	tenant_id: string,
	query: ListQuery,
) {
	return db.with_tenant(tenant_id, (client) =>
		read_list_page<AgentSummary>(
			client,
			{
				select: `a.id, a.name, a.instructions, a.task,
				         a.created_at::text, a.updated_at::text,
				         ${agent_workflow_count} AS workflow_count`,
				from: 'agents a',
				search: ['a.name', 'a.instructions', 'a.task'],
				sorts: {
					name: 'lower(a.name)',
					workflows: agent_workflow_count,
				},
				order: 'a.created_at DESC, a.id',
			},
			query,
		),
	);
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
				await client.query<RunSummary>(
					`SELECT id, status, instructions, attempts, queued_at::text,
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

/** Renames an agent or changes its instructions; false if absent. */
export function update_agent(
	db: Db,
	tenant_id: string,
	agent_id: string,
	change: { name: string; instructions: string; task?: string },
) {
	return db.with_tenant(tenant_id, async (client) => {
		const { rows } = await client.query<{
			instructions: string;
			task: string;
		}>(
			'SELECT instructions, task FROM agents WHERE id = $1 FOR UPDATE',
			[agent_id],
		);

		const before = rows[0];

		if (!before) return false;
		await guard_factory_member_work(client, agent_id);
		await client.query(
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

		return true;
	});
}

/** The procedure an agent's runs are given, if it has one. */
export function load_agent_equipment(
	db: Db,
	tenant_id: string,
	agent_id: string,
) {
	return db.with_tenant(tenant_id, async (client) => {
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
	tenant_id: string,
	equipment: { agent_id: string; procedure: string; run_id: string },
) {
	return db.with_tenant(tenant_id, async (client) => {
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
			   (agent_id, tenant_id, procedure, source_run_id)
			 VALUES ($1, $2, $3, $4)`,
			[
				equipment.agent_id,
				tenant_id,
				equipment.procedure,
				equipment.run_id,
			],
		);
	});
}

/** Sets an agent's equipment aside; false when it has none. */
export function discard_agent_equipment(
	db: Db,
	tenant_id: string,
	agent_id: string,
) {
	return db.with_tenant(tenant_id, async (client) => {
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
export function list_agent_roles(db: Db, tenant_id: string) {
	return db.with_tenant(tenant_id, async (client) => {
		const { rows } = await client.query<{
			name: string;
			instructions: string;
		}>(
			`SELECT DISTINCT ON (lower(a.name)) a.name,
			        left(a.instructions, 240) AS instructions
			 FROM agents a
			 WHERE NOT EXISTS (
			   SELECT 1 FROM factory_members m WHERE m.agent_id = a.id
			 )
			 ORDER BY lower(a.name), a.created_at LIMIT 40`,
		);

		return rows;
	});
}

const workflow_step_count = `(SELECT count(*)::int FROM workflow_steps s
	WHERE s.workflow_id = w.id)`;

const workflow_run_count = `(SELECT count(*)::int FROM runs r
	WHERE r.workflow_id = w.id)`;

const workflow_last_run = `(SELECT max(r.queued_at) FROM runs r
	WHERE r.workflow_id = w.id)`;

/**
 * One page of the tenant's saved workflows, newest first unless
 * sorted. The search looks in a workflow's name and description.
 */
export function list_workflows_page(
	db: Db,
	tenant_id: string,
	query: ListQuery,
) {
	return db.with_tenant(tenant_id, (client) =>
		read_list_page<WorkflowSummary>(
			client,
			{
				select: `w.id, w.name, w.description, w.created_at::text,
				         ${workflow_step_count} AS step_count,
				         ${workflow_run_count} AS run_count,
				         ${workflow_last_run}::text AS last_run_at`,
				from: 'workflows w',
				search: ['w.name', 'w.description'],
				sorts: {
					name: 'lower(w.name)',
					steps: workflow_step_count,
					runs: workflow_run_count,
					last_run: workflow_last_run,
				},
				order: 'w.created_at DESC, w.id',
			},
			query,
		),
	);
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
			        started_at::text, finished_at::text,
			        0 AS steps_total, 0 AS steps_done,
			        true AS is_workflow, false AS is_generating, workflow_id, $2::text AS workflow_name,
			        NULL::uuid AS agent_id, NULL::text AS agent_name
			 FROM runs WHERE workflow_id = $1 AND archived_at IS NULL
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
		.catch((cause: unknown) => {
			if (cause instanceof UnknownAgents)
				return {
					status: 'unknown_agents' as const,
					steps: cause.steps,
				};
			throw cause;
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

import type {
	ChangeAuthor,
	GeneratedWorkflow,
	PlanReport,
	WorkflowInput,
} from '@werkerai/domain';
import type { Db, Queryable } from './client/client.ts';
import { record_version } from './versions/record.ts';

type SavedAgent = { id: string; name: string; instructions: string };

/** The generator, as the author of version 1 of what a run defined. */
const generated_by = (run_id: string): ChangeAuthor => ({
	source: 'agent',
	actor_label: 'generator',
	reason: `Created from run ${run_id.slice(0, 8)}`,
});

/** Where a plan's schedule is saved, and the model its runs use. */
type ScheduleSource = {
	workspace_id: string;
	model_id: string;
	plan: PlanReport | null;
};

/**
 * Saves what a run's generator defined: its agents, the workflow and
 * its steps, and on the run both the workflow's ID and a snapshot of
 * the steps to execute. Agent plans save one standalone agent instead
 * of a workflow. Replay returns the snapshot without replacing a
 * definition the user may have edited.
 */
export function save_generated_workflow(
	db: Db,
	workspace_id: string,
	run_id: string,
	generated: GeneratedWorkflow,
	/**
	 * What the plan asked of the platform and how that stands. Its
	 * schedule is saved on the workflow or agent the plan creates, with
	 * the run's model, unless that item already has one.
	 */
	plan: PlanReport | null = null,
) {
	return db.with_workspace(workspace_id, async (client) => {
		const run = await lock_running_run(client, run_id);

		// A replay must not replace a definition the user may have edited.
		if (run.workflow) return run.workflow;

		await delete_earlier_definition(client, run_id);

		const agents = await read_reusable_agents(client, generated);
		const reused = new Set(agents.keys());

		await insert_new_agents(client, agents, {
			workspace_id,
			run_id,
			generated,
			run_instructions: run.instructions,
		});

		const snapshot = snapshot_of(generated, agents, plan);
		const first = snapshot.steps[0]!.agent!;
		const agent = { id: first.id!, name: first.name };
		const schedule = { workspace_id, model_id: run.model_id, plan };

		// A schedule runs a saved agent's own task. A reused agent keeps
		// the task it was saved with, so repeating work that reuses one
		// is saved as a one-step workflow, which carries this task.
		const as_agent =
			generated.kind === 'agent' &&
			!(plan?.schedule && reused.has(agent.name.toLowerCase()));

		if (as_agent) {
			await save_as_agent(client, schedule, {
				run_id,
				snapshot,
				agent_id: agent.id,
				// The plan belongs to the agent it created, not one it reused.
				created: !reused.has(agent.name.toLowerCase()),
			});

			return snapshot;
		}

		await save_as_workflow(client, schedule, {
			run_id,
			snapshot,
			name: generated.name,
			description: run.instructions,
		});

		return snapshot;
	});
}

/** The run, locked for the transaction; throws unless it is running. */
async function lock_running_run(client: Queryable, run_id: string) {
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

	if (!run) throw new Error('Run not visible to its workspace');

	if (run.status !== 'running')
		throw new Error('Run is no longer running');

	return run;
}

/**
 * Removes the workflow an earlier attempt of the run saved, and the
 * agents it saved that no workflow step uses.
 */
async function delete_earlier_definition(
	client: Queryable,
	run_id: string,
) {
	await client.query(
		'DELETE FROM workflows WHERE archived_at IS NULL AND source_run_id = $1',
		[run_id],
	);
	await client.query(
		`DELETE FROM agents a WHERE a.archived_at IS NULL AND a.source_run_id = $1
			 AND NOT EXISTS (
			   SELECT 1 FROM workflow_steps s WHERE s.agent_id = a.id
			 )`,
		[run_id],
	);
}

/** The workspace's saved agents the generator named, by lowercase name. */
async function read_reusable_agents(
	client: Queryable,
	generated: GeneratedWorkflow,
) {
	// An agent the workspace already has under this name is reused as it
	// is saved now: the generator was shown the saved agents and chose
	// it, and the user may have edited it since. Only new names are
	// saved as new agents.
	const { rows: existing } = await client.query<SavedAgent>(
		`SELECT DISTINCT ON (lower(a.name)) a.id, a.name, a.instructions
			 FROM agents a WHERE a.archived_at IS NULL AND lower(a.name) = ANY($1::text[])
			 AND NOT EXISTS (
			   SELECT 1 FROM factory_members m WHERE m.agent_id = a.id
			 )
			 ORDER BY lower(a.name), a.created_at`,
		[generated.agents.map((agent) => agent.name.toLowerCase())],
	);

	return new Map<string, SavedAgent>(
		existing.map((agent) => [agent.name.toLowerCase(), agent]),
	);
}

/** Saves each generated agent whose name is not in `agents`, and adds it. */
async function insert_new_agents(
	client: Queryable,
	agents: Map<string, SavedAgent>,
	run: {
		workspace_id: string;
		run_id: string;
		generated: GeneratedWorkflow;
		run_instructions: string;
	},
) {
	for (const agent of run.generated.agents) {
		const key = agent.name.toLowerCase();

		if (agents.has(key)) continue;

		const { rows } = await client.query<{ id: string }>(
			`INSERT INTO agents (workspace_id, name, instructions, source_run_id, task)
				 VALUES ($1, $2, $3, $4, $5) RETURNING id`,
			[
				run.workspace_id,
				agent.name,
				agent.instructions,
				run.run_id,
				run.generated.steps.find(
					(step) => step.agent.toLowerCase() === key,
				)?.instructions ?? run.run_instructions,
			],
		);

		await record_version(
			client,
			run.workspace_id,
			{ type: 'agent', id: rows[0]!.id },
			generated_by(run.run_id),
		);
		agents.set(key, { ...agent, id: rows[0]!.id });
	}
}

/** The generated steps, each with its saved agent. */
function snapshot_of(
	generated: GeneratedWorkflow,
	agents: Map<string, SavedAgent>,
	plan: PlanReport | null,
): WorkflowInput {
	return {
		// What the work was shaped with: every step is given it.
		...(plan?.brief && { brief: plan.brief }),
		steps: generated.steps.map((step) => {
			const agent = agents.get(step.agent.toLowerCase());

			if (!agent) throw new Error(`Step "${step.name}" has no agent`);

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
}

async function schedule_for(
	client: Queryable,
	source: ScheduleSource,
	target: { workflow_id: string } | { agent_id: string },
) {
	const { plan } = source;

	if (!plan?.schedule) return;

	// One schedule per saved item: an existing one is the user's
	// and is kept.
	await client.query(
		`INSERT INTO schedules
				   (workspace_id, workflow_id, agent_id, model_id, every,
				    minute, hour, weekday, time_zone, enabled)
				 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
				 ON CONFLICT DO NOTHING`,
		[
			source.workspace_id,
			'workflow_id' in target ? target.workflow_id : null,
			'agent_id' in target ? target.agent_id : null,
			source.model_id,
			plan.schedule.every,
			plan.schedule.minute,
			plan.schedule.hour,
			plan.schedule.weekday,
			plan.schedule.time_zone,
			plan.schedule.enabled,
		],
	);
}

/** Saves the run as a run of one standalone agent. */
async function save_as_agent(
	client: Queryable,
	schedule: ScheduleSource,
	saved: {
		run_id: string;
		snapshot: WorkflowInput;
		agent_id: string;
		/** False when the agent was saved before this run. */
		created: boolean;
	},
) {
	await client.query(
		'UPDATE runs SET workflow = $2, agent_id = $3, workflow_id = NULL, plan = $4 WHERE id = $1',
		[saved.run_id, saved.snapshot, saved.agent_id, schedule.plan],
	);

	if (!saved.created) return;

	await client.query('UPDATE agents SET plan = $2 WHERE id = $1', [
		saved.agent_id,
		schedule.plan,
	]);
	await schedule_for(client, schedule, { agent_id: saved.agent_id });
}

/** Saves the workflow and its steps, and the run as a run of it. */
async function save_as_workflow(
	client: Queryable,
	schedule: ScheduleSource,
	saved: {
		run_id: string;
		snapshot: WorkflowInput;
		name: string;
		description: string;
	},
) {
	const { workspace_id, plan } = schedule;

	const { rows: created } = await client.query<{ id: string }>(
		`INSERT INTO workflows (workspace_id, name, description, source_run_id, plan)
			 VALUES ($1, $2, $3, $4, $5) RETURNING id`,
		[workspace_id, saved.name, saved.description, saved.run_id, plan],
	);

	const workflow_id = created[0]!.id;

	for (const [position, step] of saved.snapshot.steps.entries()) {
		await client.query(
			`INSERT INTO workflow_steps
				   (workflow_id, position, workspace_id, name, agent_id, instructions)
				 VALUES ($1, $2, $3, $4, $5, $6)`,
			[
				workflow_id,
				position,
				workspace_id,
				step.name,
				step.agent!.id,
				step.instructions,
			],
		);
	}

	await record_version(
		client,
		workspace_id,
		{ type: 'workflow', id: workflow_id },
		generated_by(saved.run_id),
	);
	await client.query(
		'UPDATE runs SET workflow = $2, workflow_id = $3, plan = $4 WHERE id = $1',
		[saved.run_id, saved.snapshot, workflow_id, plan],
	);
	await schedule_for(client, schedule, { workflow_id });
}

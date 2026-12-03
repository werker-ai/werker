import type {
	ChangeAuthor,
	ItemRun,
	ListQuery,
	SavedWorkflowStep,
	StepDecide,
	Workflow,
	WorkflowInput,
	WorkflowSummary,
} from '@werkerai/domain';
import type { Db, Queryable } from './client/client.ts';
import { read_list_page } from './list-page.ts';
import {
	record_baseline,
	record_version,
} from './versions/record.ts';

const workflow_step_count = `(SELECT count(*)::int FROM workflow_steps s
	WHERE s.workflow_id = w.id)`;

const workflow_run_count = `(SELECT count(*)::int FROM runs r
	WHERE r.workflow_id = w.id)`;

const workflow_last_run = `(SELECT max(r.queued_at) FROM runs r
	WHERE r.workflow_id = w.id)`;

/**
 * One page of the workspace's saved workflows, newest first unless
 * sorted. The search looks in a workflow's name and description.
 */
export function list_workflows_page(
	db: Db,
	workspace_id: string,
	query: ListQuery,
) {
	return db.with_workspace(workspace_id, (client) =>
		read_list_page<WorkflowSummary>(
			client,
			{
				select: `w.id, w.name, w.description, w.created_at::text, w.updated_at::text,
				         ${workflow_step_count} AS step_count,
				         ${workflow_run_count} AS run_count,
				         ${workflow_last_run}::text AS last_run_at`,
				from: 'workflows w',
				where: 'w.archived_at IS NULL',
				search: ['w.name', 'w.description'],
				sorts: {
					name: 'lower(w.name)',
					steps: workflow_step_count,
					runs: workflow_run_count,
					last_run: workflow_last_run,
					updated: 'w.updated_at',
				},
				order: 'w.created_at DESC, w.id',
			},
			query,
		),
	);
}

export function list_workflows(db: Db, workspace_id: string) {
	return db.with_workspace(workspace_id, async (client) => {
		const { rows } = await client.query<WorkflowSummary>(
			`SELECT w.id, w.name, w.description, w.created_at::text,
			        (SELECT count(*)::int FROM workflow_steps s
			         WHERE s.workflow_id = w.id) AS step_count,
			        (SELECT count(*)::int FROM runs r
			         WHERE r.workflow_id = w.id) AS run_count,
			        (SELECT max(r.queued_at)::text FROM runs r
			         WHERE r.workflow_id = w.id) AS last_run_at
			 FROM workflows w WHERE w.archived_at IS NULL ORDER BY w.created_at DESC LIMIT 200`,
		);

		return rows;
	});
}

async function read_workflow(client: Queryable, workflow_id: string) {
	const { rows } = await client.query<Omit<Workflow, 'steps'>>(
		`SELECT id, name, description, source_run_id, created_at::text,
		        updated_at::text, plan->'brief' AS brief
		 FROM workflows WHERE id = $1 AND archived_at IS NULL`,
		[workflow_id],
	);

	const workflow = rows[0];

	if (!workflow) return undefined;

	const { rows: steps } = await client.query<
		SavedWorkflowStep & { agent_instructions: string }
	>(
		`SELECT s.name, s.instructions, s.agent_id, a.name AS agent_name,
		        s.for_each, s.decide, a.instructions AS agent_instructions
		 FROM workflow_steps s JOIN agents a ON a.id = s.agent_id
		 WHERE s.workflow_id = $1 ORDER BY s.position`,
		[workflow_id],
	);

	return { ...workflow, steps };
}

/** A workflow, its steps and its latest runs; undefined if absent. */
export function get_workflow(
	db: Db,
	workspace_id: string,
	workflow_id: string,
) {
	return db.with_workspace(workspace_id, async (client) => {
		const workflow = await read_workflow(client, workflow_id);

		if (!workflow) return undefined;

		const { rows: runs } = await client.query<ItemRun>(
			`SELECT id, status, model_id, instructions, attempts, queued_at::text,
			        started_at::text, finished_at::text,
			        0 AS steps_total, 0 AS steps_done,
			        true AS is_workflow, false AS is_generating, workflow_id, $2::text AS workflow_name,
			        NULL::uuid AS agent_id, NULL::text AS agent_name
			 FROM runs WHERE workflow_id = $1 AND archived_at IS NULL
			 ORDER BY queued_at DESC LIMIT 20`,
			[workflow_id, workflow.name],
		);

		const result: Workflow & { runs: ItemRun[] } = {
			...workflow,
			steps: workflow.steps.map((step) => ({
				name: step.name,
				instructions: step.instructions,
				agent_id: step.agent_id,
				agent_name: step.agent_name,
				for_each: step.for_each,
				decide: step.decide,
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
	workspace_id: string,
	workflow_id: string,
) {
	return db.with_workspace(workspace_id, async (client) => {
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
				...(step.for_each != null && { for_each: step.for_each }),
				...(step.decide && { decide: step.decide }),
			})),
			// What the work was shaped with goes to every run of it.
			...(workflow.brief && { brief: workflow.brief }),
		};

		return {
			name: workflow.name,
			description: workflow.description,
			snapshot,
		};
	});
}

/**
 * A new workflow with no steps yet, made by hand: its version 1.
 * Returns its ID.
 */
export function insert_workflow(
	db: Db,
	workspace_id: string,
	workflow: { name: string; description: string },
	by?: ChangeAuthor,
) {
	return db.with_workspace(workspace_id, async (client) => {
		const { rows } = await client.query<{ id: string }>(
			`INSERT INTO workflows (workspace_id, name, description)
			 VALUES ($1, $2, $3) RETURNING id`,
			[workspace_id, workflow.name, workflow.description],
		);

		const id = rows[0]!.id;

		await record_version(
			client,
			workspace_id,
			{ type: 'workflow', id },
			by,
		);

		return id;
	});
}

/**
 * Replaces a workflow's name, description and steps in one
 * transaction, and records the version. Returns `missing` when the workflow is not in the
 * workspace, `unknown_agents` (the step indexes) when a step names an
 * agent the workspace does not have, else `saved`.
 */
export function replace_workflow(
	db: Db,
	workspace_id: string,
	workflow_id: string,
	workflow: {
		name: string;
		description: string;
		steps: readonly {
			name: string;
			agent_id: string;
			instructions: string;
			for_each?: number | null | undefined;
			decide?: StepDecide | null | undefined;
		}[];
	},
	by?: ChangeAuthor,
) {
	const entity = { type: 'workflow', id: workflow_id } as const;

	return db
		.with_workspace(
			workspace_id,
			async (
				client,
			): Promise<
				| { status: 'saved' | 'missing' }
				| { status: 'unknown_agents'; steps: number[] }
			> => {
				await record_baseline(client, workspace_id, entity);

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
					'SELECT id FROM agents WHERE archived_at IS NULL AND id = ANY($1::uuid[])',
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
					   (workflow_id, position, workspace_id, name, agent_id, instructions, for_each, decide)
					 VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
						[
							workflow_id,
							position,
							workspace_id,
							step.name,
							step.agent_id,
							step.instructions,
							step.for_each ?? null,
							step.decide ? JSON.stringify(step.decide) : null,
						],
					);
				}

				await record_version(client, workspace_id, entity, by);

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

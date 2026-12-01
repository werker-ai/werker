import {
	get_agent as db_get_agent,
	get_workflow as db_get_workflow,
	list_agents as db_list_agents,
	list_agents_page as db_list_agents_page,
	list_workflows as db_list_workflows,
	list_workflows_page as db_list_workflows_page,
	update_agent as db_update_agent,
	discard_agent_equipment,
	insert_agent,
	insert_workflow,
	replace_workflow,
	type Db,
} from '@werkerai/db';
import type {
	ChangeAuthor,
	ListQuery,
	StepDecide,
} from '@werkerai/domain';
import { workflow_step_problems } from '@werkerai/rules';
import { is_id } from './ids.ts';

function agent_input(change: {
	name: string;
	instructions: string;
	task?: string;
}) {
	const name = change.name.trim();
	const instructions = change.instructions.trim();

	if (!name) throw new TypeError('An agent needs a name.');

	if (!instructions)
		throw new TypeError('An agent needs instructions.');
	const task = change.task?.trim();

	if (task !== undefined && !task)
		throw new TypeError('An agent needs a task.');

	const agent = { name, instructions };

	return task === undefined ? agent : { ...agent, task };
}

/** One page of the workspace's saved agents. */
export function list_agents_page(
	db: Db,
	workspace_id: string,
	query: ListQuery,
) {
	return db_list_agents_page(db, workspace_id, query);
}

export function list_agents(db: Db, workspace_id: string) {
	return db_list_agents(db, workspace_id);
}

/** An agent and the saved workflows that use it; undefined if absent. */
export async function get_agent(
	db: Db,
	workspace_id: string,
	agent_id: string,
) {
	if (!is_id(agent_id)) return undefined;

	return db_get_agent(db, workspace_id, agent_id);
}

/**
 * Sets an agent's equipment aside, so its next run works the job out
 * again. False when the agent has none.
 */
export async function discard_equipment(
	db: Db,
	workspace_id: string,
	agent_id: string,
) {
	if (!is_id(agent_id)) return false;

	return discard_agent_equipment(db, workspace_id, agent_id);
}

/** A new agent with a name and standing instructions for its role. */
export function create_agent(
	db: Db,
	workspace_id: string,
	agent: { name: string; instructions: string; task?: string },
	by?: ChangeAuthor,
) {
	return insert_agent(db, workspace_id, agent_input(agent), by);
}

/**
 * Changes an agent's name and standing instructions. Runs already
 * queued keep the agent as it was; later runs use the change.
 * False when the agent is not in the workspace.
 */
export async function update_agent(
	db: Db,
	workspace_id: string,
	agent_id: string,
	change: { name: string; instructions: string; task?: string },
	by?: ChangeAuthor,
) {
	const input = agent_input(change);

	if (!is_id(agent_id)) return false;

	return db_update_agent(db, workspace_id, agent_id, input, by);
}

/** One page of the workspace's saved workflows. */
export function list_workflows_page(
	db: Db,
	workspace_id: string,
	query: ListQuery,
) {
	return db_list_workflows_page(db, workspace_id, query);
}

export function list_workflows(db: Db, workspace_id: string) {
	return db_list_workflows(db, workspace_id);
}

/** A workflow, its steps and its latest runs; undefined if absent. */
export async function get_workflow(
	db: Db,
	workspace_id: string,
	workflow_id: string,
) {
	if (!is_id(workflow_id)) return undefined;

	return db_get_workflow(db, workspace_id, workflow_id);
}

/** A new workflow with no steps yet. Returns its ID. */
export function create_workflow(
	db: Db,
	workspace_id: string,
	workflow: { name: string; description?: string },
	by?: ChangeAuthor,
) {
	const name = workflow.name.trim();

	if (!name) throw new TypeError('A workflow needs a name.');

	return insert_workflow(
		db,
		workspace_id,
		{ name, description: workflow.description?.trim() ?? '' },
		by,
	);
}

/**
 * Saves a workflow's name, description and steps, replacing its
 * steps. Each step names one of the workspace's agents. Problems are
 * thrown as a TypeError; false when the workflow is not in the
 * workspace.
 */
export async function save_workflow(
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
			/** Run once per listed item, this many at once; null for once. */
			for_each?: number | null;
			/** The question asked once it is done; null for none. */
			decide?: StepDecide | null;
		}[];
	},
	by?: ChangeAuthor,
) {
	const name = workflow.name.trim();

	const steps = workflow.steps.map((step) => ({
		name: step.name.trim(),
		agent_id: step.agent_id,
		instructions: step.instructions.trim(),
		for_each: step.for_each ?? null,
		decide: step.decide
			? {
					...step.decide,
					question: step.decide.question.trim(),
					if_true: step.decide.if_true.trim(),
					if_false: step.decide.if_false.trim(),
				}
			: null,
	}));

	const problems = [
		...(name ? [] : ['A workflow needs a name.']),
		// The builder calls a step's instructions its task.
		...workflow_step_problems(steps, { instructions: 'a task' }),
		...steps.flatMap((step, index) =>
			is_id(step.agent_id)
				? []
				: [`Step ${index + 1} needs an agent.`],
		),
	];

	if (problems.length) throw new TypeError(problems.join(' '));

	if (!is_id(workflow_id)) return false;

	const saved = await replace_workflow(
		db,
		workspace_id,
		workflow_id,
		{ name, description: workflow.description.trim(), steps },
		by,
	);

	if (saved.status === 'unknown_agents') {
		throw new TypeError(
			saved.steps
				.map(
					(index) =>
						`Step ${index + 1} uses an agent that no longer exists.`,
				)
				.join(' '),
		);
	}

	return saved.status === 'saved';
}

import type { GeneratedWorkflow, StepDecide } from '@werkerai/domain';
import { batch_limits } from './batch.ts';

/**
 * Problems that stop a list of steps being run as a workflow, as
 * sentences a model or person can act on. Empty when the steps are
 * usable. `instructions` names that field as the reader knows it:
 * "instructions" for the generator, "a task" in the builder.
 */
export function workflow_step_problems(
	steps: readonly {
		name: string;
		instructions: string;
		for_each?: number | null | undefined;
		decide?: StepDecide | null | undefined;
	}[],
	options: { instructions?: string } = {},
): string[] {
	const instructions = options.instructions ?? 'instructions';

	if (steps.length === 0)
		return ['A workflow needs at least one step.'];
	const problems: string[] = [];
	const seen = new Set<string>();
	steps.forEach((step, index) => {
		const name = step.name.trim();
		const label = name ? `Step "${name}"` : `Step ${index + 1}`;

		if (!name) problems.push(`${label} needs a name.`);

		if (!step.instructions.trim()) {
			problems.push(`${label} needs ${instructions}.`);
		}

		if (name && seen.has(name.toLowerCase())) {
			problems.push(`${label} uses a name another step already has.`);
		}

		seen.add(name.toLowerCase());

		if (step.decide)
			problems.push(
				...decide_problems(steps, index, label, step.decide),
			);

		if (step.for_each == null) return;

		const { min, max } = batch_limits.concurrency;

		if (
			!Number.isInteger(step.for_each) ||
			step.for_each < min ||
			step.for_each > max
		)
			problems.push(
				`${label} runs ${min} to ${max} jobs at once, as a whole number.`,
			);

		// The step before it lists the items; nothing waits for the jobs.
		if (index === 0 || index !== steps.length - 1)
			problems.push(
				`${label} runs once per item, so it must be the last step and follow the step that lists the items.`,
			);
	});

	return problems;
}

/**
 * Problems with the decide question on the step at `index`: it needs
 * its question and what yes and no mean, and a step after it to
 * decide about. Skipping a for_each step is the same as stopping, so
 * the step before one may only go on or stop.
 */
function decide_problems(
	steps: readonly { for_each?: number | null | undefined }[],
	index: number,
	label: string,
	decide: StepDecide,
): string[] {
	const problems: string[] = [];

	if (!decide.question.trim())
		problems.push(`${label} needs a question to decide with.`);

	if (!decide.if_true.trim() || !decide.if_false.trim())
		problems.push(`${label} needs to say what yes and no mean.`);

	if (decide.on_yes === decide.on_no)
		problems.push(`${label} does the same for yes and no.`);

	if (steps[index]!.for_each != null)
		problems.push(
			`${label} runs once per item, so it cannot decide what comes next.`,
		);
	else if (index === steps.length - 1)
		problems.push(
			`${label} is the last step, so there is nothing after it to decide about.`,
		);
	else if (
		steps[index + 1]!.for_each != null &&
		(decide.on_yes === 'skip_next' || decide.on_no === 'skip_next')
	)
		problems.push(
			`${label} comes before a step that runs once per item, so it can only go on or stop.`,
		);

	return problems;
}

/**
 * Problems with a generated workflow, as sentences the generator can
 * act on: a missing name, agents without names or instructions or
 * with a duplicate name, the steps' own problems, steps naming an
 * agent that is not defined, and agents no step uses.
 */
export function generated_workflow_problems(
	workflow: GeneratedWorkflow,
): string[] {
	const problems: string[] = [];

	if (
		workflow.kind === 'agent' &&
		(workflow.agents.length !== 1 || workflow.steps.length !== 1)
	) {
		problems.push(
			'An agent plan needs exactly one agent and one task.',
		);
	}

	if (!workflow.name.trim())
		problems.push('The workflow needs a name.');

	if (workflow.agents.length === 0)
		problems.push('A workflow needs at least one agent.');
	const agents = new Set<string>();
	workflow.agents.forEach((agent, index) => {
		const name = agent.name.trim();
		const label = name ? `Agent "${name}"` : `Agent ${index + 1}`;

		if (!name) problems.push(`${label} needs a name.`);

		if (!agent.instructions.trim())
			problems.push(`${label} needs instructions.`);

		if (name && agents.has(name.toLowerCase()))
			problems.push(
				`${label} uses a name another agent already has.`,
			);
		agents.add(name.toLowerCase());
	});
	problems.push(...workflow_step_problems(workflow.steps));
	const used = new Set<string>();

	for (const step of workflow.steps) {
		const agent = step.agent.trim().toLowerCase();
		used.add(agent);

		if (!agents.has(agent)) {
			problems.push(
				`Step "${step.name.trim()}" uses agent "${step.agent.trim()}", which is not defined.`,
			);
		}
	}

	for (const agent of workflow.agents) {
		const name = agent.name.trim();

		if (name && !used.has(name.toLowerCase()))
			problems.push(`Agent "${name}" is not used by any step.`);
	}

	return problems;
}

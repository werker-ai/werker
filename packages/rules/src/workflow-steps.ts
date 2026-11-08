import type { WorkflowStep } from '@werkerai/domain';

/**
 * Problems that stop a list of steps being run as a workflow, as
 * sentences a model can act on. Empty when the steps are usable.
 */
export function workflow_step_problems(
	steps: readonly WorkflowStep[],
): string[] {
	if (steps.length === 0)
		return ['A workflow needs at least one step.'];
	const problems: string[] = [];
	const seen = new Set<string>();
	steps.forEach((step, index) => {
		const name = step.name.trim();
		const label = name ? `Step "${name}"` : `Step ${index + 1}`;
		if (!name) problems.push(`${label} needs a name.`);
		if (!step.instructions.trim()) {
			problems.push(`${label} needs instructions.`);
		}
		if (name && seen.has(name.toLowerCase())) {
			problems.push(`${label} uses a name another step already has.`);
		}
		seen.add(name.toLowerCase());
	});
	return problems;
}

import { short } from '#lib/factory/status.js';

/** The longest purpose line a page's header shows. */
const line_limit = 140;

/**
 * What an agent is for, in a line: the first sentence of its role,
 * without "You" or "You are a". Agents have no description of their own.
 */
export function agent_line(instructions: string, task: string) {
	const said = short(instructions || task, 400)
		.replace(/^you (are (an? |the )?)?/i, '')
		.replace(/[.:](?=\s|$).*$/, '');

	return short(
		said.charAt(0).toUpperCase() + said.slice(1),
		line_limit,
	);
}

/**
 * What a workflow is for, in a line. A generated one's description is
 * the whole request it was made from, so its steps say it better.
 */
export function workflow_line(workflow: {
	readonly description: string;
	readonly source_run_id: string | null;
	readonly steps: readonly { readonly name: string }[];
}) {
	return short(
		workflow.source_run_id && workflow.steps.length
			? workflow.steps.map((step) => step.name).join(' → ')
			: workflow.description,
		line_limit,
	);
}

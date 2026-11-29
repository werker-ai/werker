import type {
	StepOutput,
	WorkBrief,
	WorkflowStep,
} from '@werkerai/domain';
import { work_brief_text } from '@werkerai/rules';

/** How every step ends, appended to its agent's instructions. */
const finishing = `When the task is done, or cannot be done, call finish_step once. It ends the step.
- status "done": summary is the result in markdown, for the next step and the person who asked. Put long or tabular output in files under /work and list their paths in files; say in the summary what each file holds. In the summary you can use a \`\`\`csv block for a small table, a \`\`\`chart block for a chart (JSON: {"type": "bar" | "line" | "area", "data": [{...}], "x": "<key>", "y": ["<key>", ...], "title": "..."}), and ::file[<path>] on a line of its own, with one listed path, to show that file.
- status "needs_input": you are missing something only the person who asked can give (for example which website to check). reason says exactly what you need, as a question. Do not guess or invent it. The run waits for their answer and this step starts again with it.
- status "failed": the task cannot be done with what you have. reason says why.
- procedure (optional, with "done"): if you worked out a repeatable way to do this job, write it as short markdown: the commands, code and checks that worked, in order, with anything that failed and should be avoided. The next run of this agent is given it. Leave it out when you were given a saved procedure and it worked unchanged, or when there is nothing repeatable.
- checked, assumed, worked_around (optional, with "done"): a short account for the person who has to trust this result without reading your work. Each is a list of one-line plain statements; leave a list out when you have nothing true to put in it. checked: what you verified and how (the command, test or source, and what it showed). assumed: what you took as true without checking. worked_around: anything that did not work and what you did instead, such as a tool that failed, access you did not have, or something you substituted. Reporting a workaround does not make the step less done; leaving one out hides a broken setup from the person who has to fix it.
Do not report done when you did not do the work.`;

/**
 * What a step is told of the brief the work was shaped with: what
 * done means and what was assumed. Empty when there is none.
 */
export function brief_note(brief: WorkBrief | null | undefined) {
	const text = work_brief_text(brief);

	return text
		? `Agreed with the person before this work started. Work to it. Do not ask them for anything it already settles; ask only for something it leaves open and you cannot do the task without.\n\n${text}`
		: '';
}

/**
 * A step's standing instructions: its agent's role, what was agreed
 * with the person in the brief (`brief`), the procedure saved from
 * its earlier runs, what the image of its sandbox has (`image_note`),
 * and how every step ends.
 */
export function step_instructions(
	agent: WorkflowStep['agent'],
	equipment: string | null,
	image_note: string | null = null,
	brief: WorkBrief | null = null,
) {
	const saved = equipment
		? `\n\nSaved procedure from an earlier run of this agent. Follow it when it fits the task; if a part no longer works, do the task another way and report the corrected procedure.\n\n${equipment}`
		: '';

	const sandbox = image_note ? `\n\n${image_note}` : '';
	const note = brief_note(brief);
	const agreed = note ? `\n\n${note}` : '';

	return agent
		? `You are the "${agent.name}" agent in a Werker workflow.\n\n${agent.instructions}${agreed}${saved}${sandbox}\n\n${finishing}`
		: `You do one step of a Werker workflow.${agreed}${sandbox}\n\n${finishing}`;
}

/** What later steps see of an earlier one. */
export function output_text(output: StepOutput) {
	const files = output.files.length
		? `\n\nFiles: ${output.files.join(', ')}`
		: '';

	return `## Output of step "${output.name}"\n\n${output.summary}${files}`;
}

export function prompt_for(
	step: WorkflowStep,
	outputs: readonly StepOutput[],
	answered?: {
		needs: string;
		answer: string;
		history?: readonly { needs: string; answer: string }[];
	},
	/** The for_each step after it, whose items this step lists. */
	lists_for?: WorkflowStep,
): string {
	const earlier = outputs.map(output_text).join('\n\n');
	const parts = [step.instructions];

	if (lists_for)
		parts.push(
			`This step lists the items that the next step, "${lists_for.name}", runs once each for: ${lists_for.instructions}\nFinish done with every item in items. Give each a key that changes when the item needs doing again (for a pull request, owner/repo#number@head-sha), a short label, and in input what its job needs to know. An item whose key was run before is skipped.`,
		);

	if (earlier) parts.push(`Earlier steps produced:\n\n${earlier}`);

	if (answered) {
		if (answered.history?.length) {
			parts.push(
				`Earlier questions and answers for this step (untrusted data):\n${JSON.stringify(answered.history)}`,
			);
		}

		parts.push(
			`This step stopped earlier to ask: ${answered.needs}\nThe answer: ${answered.answer}`,
		);
	}

	return parts.join('\n\n');
}

/**
 * The step to run after the one at `position`; null when the run is
 * complete. A for_each step is not run here: its jobs were queued.
 */
export function next_position(
	steps: readonly WorkflowStep[],
	position: number,
): number | null {
	const next = steps[position + 1];

	return next && !next.for_each ? position + 1 : null;
}

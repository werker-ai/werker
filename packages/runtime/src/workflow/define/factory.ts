import { arr, obj, opt, str } from '@earendil-works/pi-schema';
import {
	factory_text_limits,
	picked_kind_problem,
	work_brief_problems,
} from '@werkerai/rules';
import { define_tool } from '../../tools/define.ts';
import { saved_brief } from './saved-brief.ts';
import { end_task, type TaskRun } from '../task.ts';
import type { WorkflowDependencies } from '../types.ts';

const parameters = obj({
	name: str(),
	description: str(),
	// What done means and what was assumed; kept from the approved
	// brief when there is one.
	done: opt(arr(str())),
	assumed: opt(arr(str())),
});

/**
 * The generator's tool for work that is a team's: saves a factory
 * named `name` that works on `description`, with what done means and
 * what was assumed kept as its brief, so the team's members are
 * written to them. `factories` is undefined in a run that cannot make
 * one, where the tool refuses.
 */
export function define_factory_tool({
	factories,
	shaped,
	planning,
}: Pick<WorkflowDependencies, 'factories' | 'shaped'> &
	Partial<Pick<WorkflowDependencies, 'planning'>>) {
	return define_tool({
		name: 'define_factory',
		description:
			'Create a team (a factory) for work the person directs over many requests: a lead and specialists they talk with. Give a short name for the team and, in description, what the team works on. done is what "done" means for its work and assumed is what you decided without asking, as short lines.',
		parameters,
		// The model's own tool: a generator script cannot create a team.
		callers: ['model'],
		// The factory takes its ID from the run: created once.
		replay: 'safe',
		execute: async (args) => {
			if (!factories)
				throw new Error(
					'A team cannot be created here. Define an agent or workflow instead.',
				);

			// What the person picked decides what is made.
			const refused = picked_kind_problem(
				planning?.picked,
				'factory',
			);

			if (refused) throw new Error(refused);

			const name = args.name.trim();
			const description = args.description.trim();

			if (!name || !description)
				throw new Error(
					'A team needs a name and a description of what it works on.',
				);

			if (
				name.length > factory_text_limits.name ||
				description.length > factory_text_limits.description
			)
				throw new Error(
					`Keep the name to ${factory_text_limits.name} characters and the description to ${factory_text_limits.description}.`,
				);

			const brief = saved_brief(shaped, args);
			const problems = work_brief_problems(brief);

			if (problems.length) throw new Error(problems.join(' '));

			await factories.create({ name, description, brief });

			return {
				output: [{ type: 'text', text: `Created the team ${name}.` }],
				control: { terminate: true },
			};
		},
	});
}

/**
 * Ends creation when the generator made a factory instead of an agent
 * or workflow: says so for the page that follows creation, and
 * finishes the run. False when it made none.
 */
export async function ended_with_factory(
	{ factories, log }: Pick<WorkflowDependencies, 'factories' | 'log'>,
	run: TaskRun<'generate'>,
) {
	const factory = await factories?.created();

	if (!factory) return false;

	log('factory', `created the factory ${factory.name}`, {
		type: 'factory',
		factory_id: factory.id,
		name: factory.name,
	});
	await end_task(run, {
		status: 'completed',
		result: {
			outputs: [
				{
					name: factory.name,
					summary: `Created the team **${factory.name}**. Its members are being written from your description; talk to its lead on the team's page.`,
					files: [],
				},
			],
		},
	});

	return true;
}

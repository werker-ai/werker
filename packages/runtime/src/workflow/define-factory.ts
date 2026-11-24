import { obj, str } from '@earendil-works/pi-schema';
import { define_tool } from '../tool.ts';
import { end_task, type TaskRun } from './task.ts';
import type {
	FactoryCreation,
	WorkflowDependencies,
} from './types.ts';

const parameters = obj({ name: str(), description: str() });

/**
 * The generator's tool for work that is a team's: saves a factory
 * named `name` that works on `description`. `factories` is undefined
 * in a run that cannot make one, where the tool refuses.
 */
export function define_factory_tool(
	factories: FactoryCreation | undefined,
) {
	return define_tool({
		name: 'define_factory',
		description:
			'Create a team (a factory) for work the person directs over many requests: a lead and specialists they talk with. Give a short name for the team and, in description, what the team works on.',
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

			const name = args.name.trim();
			const description = args.description.trim();

			if (!name || !description)
				throw new Error(
					'A team needs a name and a description of what it works on.',
				);

			await factories.create({ name, description });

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

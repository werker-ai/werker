import type { PickedItem, RunModel } from '@werkerai/domain';
import { defineCommand } from 'citty';
import { connect } from '../client.ts';
import { guide as guide_text } from '../guide.ts';
import { guarded, print } from '../output.ts';
import { json_flag } from './shared.ts';

type Mentionable = Record<
	'connections' | 'agents' | 'workflows' | 'projects' | 'starters',
	readonly PickedItem[]
>;

type Context = Mentionable & {
	models: readonly RunModel[];
	tools: readonly string[];
};

const section = (
	title: string,
	items: readonly { id: string; name: string }[],
) =>
	items.length
		? [title, ...items.map(({ id, name }) => `  ${id}  ${name}`), '']
		: [];

const context_lines = (context: Context) => [
	...section(
		'Models',
		context.models.map(({ id, label }) => ({ id, name: label })),
	),
	...section('Connections', context.connections),
	...section('Agents', context.agents),
	...section('Workflows', context.workflows),
	...section('Projects', context.projects),
	...section('Starters', context.starters),
	`Tools: ${context.tools.join(', ') || 'none'}`,
];

export const context = defineCommand({
	meta: {
		name: 'context',
		description:
			'What this workspace has: models, connections, saved agents and workflows, projects',
	},
	args: json_flag,
	run: ({ args }) =>
		guarded(async () => {
			const client = connect();

			const [models, mentionable, tools] = await Promise.all([
				client.call<RunModel[]>('workspace.models'),
				client.call<Mentionable>('workspace.mentionable'),
				client.call<string[]>('workspace.tools'),
			]);

			print(
				{ models, ...mentionable, tools },
				args.json,
				context_lines,
			);
		}),
});

export const guide = defineCommand({
	meta: {
		name: 'guide',
		description: 'How an agent should use this CLI',
	},
	run: () => {
		console.log(guide_text);
	},
});

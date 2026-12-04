import type { RunModel } from '@werkerai/domain';
import { defineCommand } from 'citty';
import { connect, type Client } from '../client.ts';
import { usage } from '../failure.ts';
import { follow_run, run_lines } from '../follow.ts';
import {
	attached_files,
	given_text,
	ids,
	whole_number,
} from '../input.ts';
import { guarded, print } from '../output.ts';
import { file_flag, follow_flags, json_flag } from './shared.ts';

const kinds = ['agent', 'workflow', 'factory'];

/** The model asked for, or the only one there is. */
export async function chosen_model(
	client: Client,
	model: string | undefined,
) {
	if (model) return model;

	const models = await client.call<RunModel[]>('workspace.models');
	const [only, ...others] = models;

	if (only && !others.length) return only.id;

	throw usage(
		models.length
			? `Choose a model with --model: ${models.map(({ id }) => id).join(', ')}.`
			: 'This workspace has no model. Connect one in Werker, in Admin → Connections.',
	);
}

/** The operation the flags ask for, with its input. */
async function asked(
	client: Client,
	args: {
		_: readonly string[];
		file?: string | undefined;
		agent?: string | undefined;
		workflow?: string | undefined;
		model?: string | undefined;
		kind?: string | undefined;
		project?: string | undefined;
		starter?: string | undefined;
		connections?: string | undefined;
		agents?: string | undefined;
		workflows?: string | undefined;
		attach?: string | undefined;
	},
) {
	const saved = [args.agent, args.workflow].filter(Boolean);

	if (saved.length > 1)
		throw usage('Give --agent or --workflow, not both.');

	if (saved.length && (args._.length || args.file || args.attach))
		throw usage(
			'Saved work runs as it was saved. Leave out the description and files.',
		);

	if (args.kind && !kinds.includes(args.kind))
		throw usage(`--kind is one of ${kinds.join(', ')}.`);

	if (args.agent)
		return {
			operation: 'agents.run',
			input: {
				agent_id: args.agent,
				model_id: await chosen_model(client, args.model),
			},
		};

	if (args.workflow)
		return {
			operation: 'workflows.run',
			input: {
				workflow_id: args.workflow,
				model_id: await chosen_model(client, args.model),
			},
		};

	const description = await given_text(
		args._,
		args.file,
		'a description',
	);

	return {
		operation: 'runs.start',
		input: {
			description,
			model_id: await chosen_model(client, args.model),
			time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
			connection_ids: ids(args.connections),
			agent_ids: ids(args.agents),
			workflow_ids: ids(args.workflows),
			...(args.project && { project_id: args.project }),
			...(args.starter && { starter_id: args.starter }),
			...(args.kind && { kind: args.kind }),
			attachments: attached_files(args.attach),
		},
	};
}

export const run = defineCommand({
	meta: {
		name: 'run',
		description:
			'Start work from a description, or run a saved agent or workflow. Prints the run’s ID and returns.',
	},
	args: {
		description: {
			type: 'positional',
			description: 'What to do, or - to read it from stdin',
			required: false,
		},
		...file_flag,
		model: { type: 'string', description: 'The model’s ID' },
		agent: { type: 'string', description: 'Run this saved agent' },
		workflow: {
			type: 'string',
			description: 'Run this saved workflow',
		},
		kind: {
			type: 'string',
			description: 'Make an agent, workflow or factory',
		},
		connections: {
			type: 'string',
			description: 'Connections it is to use, by ID, with commas',
		},
		agents: {
			type: 'string',
			description: 'Saved agents it is to reuse, by ID',
		},
		workflows: {
			type: 'string',
			description: 'Saved workflows it is to reuse, by ID',
		},
		project: {
			type: 'string',
			description: 'The project to work in, by ID',
		},
		starter: {
			type: 'string',
			description: 'The starter to make its team from, by ID',
		},
		attach: {
			type: 'string',
			description:
				'Files to work from, by path, with commas; they are put in /work/attachments',
		},
		follow: {
			type: 'boolean',
			description: 'Wait for it, and print its result',
		},
		...follow_flags,
		...json_flag,
	},
	run: ({ args }) =>
		guarded(async () => {
			const client = connect();
			const timeout_s = whole_number(args.timeout, 'timeout');
			const { operation, input } = await asked(client, args);

			const { run_id } = await client.call<{ run_id: string }>(
				operation,
				input,
			);

			if (!args.follow) {
				print({ run_id }, args.json, () => [run_id]);

				return undefined;
			}

			console.error(run_id);

			const { run: ended, code } = await follow_run(client, run_id, {
				timeout_s,
				quiet: args.quiet,
			});

			print(ended, args.json, run_lines);

			return code;
		}),
});

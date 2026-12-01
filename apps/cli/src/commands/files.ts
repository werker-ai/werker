import type { StepResult } from '@werkerai/domain';
import { defineCommand } from 'citty';
import { existsSync, writeFileSync } from 'node:fs';
import { basename } from 'node:path';
import { connect, type Client } from '../client.ts';
import { CliError, usage } from '../failure.ts';
import { guarded, print } from '../output.ts';
import { json_flag } from './shared.ts';

const run_files = async (client: Client, run_id: string) =>
	(await client.call<StepResult[]>('runs.steps', { run_id })).flatMap(
		(step) =>
			step.files.map((file) => ({ ...file, step: step.name })),
	);

/**
 * Where a download is written: where asked, else a file of its name
 * here. An agent chose that name, so it never leaves this folder.
 */
export function output_path(
	name: string,
	out: string | undefined,
	force: boolean | undefined,
) {
	const path =
		out ?? basename(name.replaceAll('\\', '/')).replace(/^\.+/, '');

	if (!path) throw usage('Say where to write it, with --out.');

	if (existsSync(path) && !force)
		throw new CliError(
			`${path} is there already. Use --out or --force.`,
		);

	return path;
}

const out_flags = {
	out: { type: 'string', description: 'Where to write it' },
	force: {
		type: 'boolean',
		description: 'Write over a file that is there',
	},
} as const;

const run_arg = {
	run: {
		type: 'positional',
		description: 'The run’s ID',
		required: true,
	},
} as const;

const list = defineCommand({
	meta: { name: 'list', description: 'The files a run’s steps made' },
	args: { ...run_arg, ...json_flag },
	run: ({ args }) =>
		guarded(async () => {
			print(
				await run_files(connect(), args.run),
				args.json,
				(files) =>
					files.map(
						(file) => `${file.id}  ${file.size}  ${file.path}`,
					),
			);
		}),
});

const get = defineCommand({
	meta: { name: 'get', description: 'Download one of a run’s files' },
	args: {
		...run_arg,
		file: {
			type: 'positional',
			description: 'The file’s ID',
			required: true,
		},
		...out_flags,
	},
	run: ({ args }) =>
		guarded(async () => {
			const client = connect();

			const file = (await run_files(client, args.run)).find(
				({ id }) => id === args.file,
			);

			if (!file) throw new CliError('The run has no such file.');

			const path = output_path(file.name, args.out, args.force);

			writeFileSync(
				path,
				await client.download(
					`/runs/${encodeURIComponent(args.run)}/files/${encodeURIComponent(file.id)}`,
				),
			);
			console.log(path);
		}),
});

const project = defineCommand({
	meta: {
		name: 'project',
		description: 'Download a project as a zip',
	},
	args: {
		project: {
			type: 'positional',
			description: 'The project’s ID',
			required: true,
		},
		...out_flags,
	},
	run: ({ args }) =>
		guarded(async () => {
			const path = output_path(
				`${args.project}.zip`,
				args.out,
				args.force,
			);

			writeFileSync(
				path,
				await connect().download(
					`/projects/${encodeURIComponent(args.project)}/download`,
				),
			);
			console.log(path);
		}),
});

export const files = defineCommand({
	meta: {
		name: 'files',
		description: 'Download what runs and projects hold',
	},
	subCommands: { list, get, project },
});

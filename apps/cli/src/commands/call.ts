import type { ApiOperation } from '@werkerai/domain';
import { defineCommand } from 'citty';
import { connect, type OperationInput } from '../client.ts';
import { usage } from '../failure.ts';
import { read_file, read_stdin } from '../input.ts';
import { guarded, print } from '../output.ts';
import { json_flag } from './shared.ts';

async function input_text(
	input: string | undefined,
	file: string | undefined,
) {
	if (input !== undefined) return input;

	if (file === '-') return read_stdin('the input');

	return file ? read_file(file) : '{}';
}

/** The input as given; the server says what does not fit. */
function parsed(text: string): OperationInput {
	try {
		return JSON.parse(text);
	} catch {
		throw usage('The input is not JSON.');
	}
}

export const call = defineCommand({
	meta: {
		name: 'call',
		description: 'Run any operation this Werker has, by name',
	},
	args: {
		operation: {
			type: 'positional',
			description: 'Its name, such as schedules.get',
			required: false,
		},
		list: {
			type: 'boolean',
			description: 'List the operations, or describe the one named',
		},
		input: { type: 'string', description: 'Its input, as JSON' },
		file: {
			type: 'string',
			description: 'Read the input from a file, or - for stdin',
		},
		...json_flag,
	},
	run: ({ args }) =>
		guarded(async () => {
			const client = connect();

			if (args.list) {
				const all = await client.get<ApiOperation[]>('/operations');

				const named = args.operation
					? all.filter(({ name }) => name === args.operation)
					: all;

				print(named, args.json, () =>
					named.flatMap(({ name, kind, summary, input }) => [
						`${name} (${kind})  ${summary}`,
						...(args.operation
							? [JSON.stringify(input, null, 2)]
							: []),
					]),
				);

				return;
			}

			if (!args.operation)
				throw usage('Name an operation, or use --list.');

			console.log(
				JSON.stringify(
					await client.call(
						args.operation,
						parsed(await input_text(args.input, args.file)),
					),
					null,
					2,
				),
			);
		}),
});

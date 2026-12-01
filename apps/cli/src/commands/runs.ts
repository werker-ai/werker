import type {
	ListPage,
	RunDetail,
	RunSummary,
} from '@werkerai/domain';
import { defineCommand } from 'citty';
import { connect } from '../client.ts';
import { follow_run, run_lines } from '../follow.ts';
import { whole_number } from '../input.ts';
import { guarded, one_line, print } from '../output.ts';
import { follow_flags, json_flag } from './shared.ts';

const run_arg = {
	run: {
		type: 'positional',
		description: 'The run’s ID',
		required: true,
	},
} as const;

const list = defineCommand({
	meta: { name: 'list', description: 'List runs, newest first' },
	args: {
		search: { type: 'string', description: 'Words to look for' },
		page: { type: 'string', description: 'From 0', default: '0' },
		...json_flag,
	},
	run: ({ args }) =>
		guarded(async () => {
			const page = await connect().call<ListPage<RunSummary>>(
				'runs.list',
				{
					search: args.search ?? '',
					page: whole_number(args.page, 'page'),
					page_size: 25,
				},
			);

			print(page, args.json, ({ rows, total }) => [
				...rows.map(
					(run) =>
						`${run.id}  ${run.status.padEnd(11)}  ${one_line(run.workflow_name ?? run.agent_name ?? run.instructions)}`,
				),
				`${rows.length} of ${total}`,
			]);
		}),
});

const get = defineCommand({
	meta: {
		name: 'get',
		description: 'A run’s status, result and what it asks',
	},
	args: { ...run_arg, ...json_flag },
	run: ({ args }) =>
		guarded(async () => {
			print(
				await connect().call<RunDetail>('runs.get', {
					run_id: args.run,
				}),
				args.json,
				run_lines,
			);
		}),
});

const follow = defineCommand({
	meta: {
		name: 'follow',
		description:
			'Follow a run until it ends or asks something; the exit code says which',
	},
	args: { ...run_arg, ...follow_flags, ...json_flag },
	run: ({ args }) =>
		guarded(async () => {
			const { run, code } = await follow_run(connect(), args.run, {
				timeout_s: whole_number(args.timeout, 'timeout'),
				quiet: args.quiet,
			});

			print(run, args.json, run_lines);

			return code;
		}),
});

const cancel = defineCommand({
	meta: { name: 'cancel', description: 'Stop a run' },
	args: { ...run_arg, ...json_flag },
	run: ({ args }) =>
		guarded(async () => {
			print(
				await connect().call<{ run_id: string }>('runs.cancel', {
					run_id: args.run,
				}),
				args.json,
				() => ['Stopped.'],
			);
		}),
});

const rerun = defineCommand({
	meta: {
		name: 'rerun',
		description: 'Run a run’s saved work again, as it is now',
	},
	args: { ...run_arg, ...json_flag },
	run: ({ args }) =>
		guarded(async () => {
			print(
				await connect().call<{ run_id: string }>('runs.rerun', {
					run_id: args.run,
				}),
				args.json,
				({ run_id }) => [run_id],
			);
		}),
});

export const runs = defineCommand({
	meta: { name: 'runs', description: 'List, read and stop runs' },
	subCommands: { list, get, follow, cancel, rerun },
});

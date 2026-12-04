import type { InstanceSettings } from '@werkerai/db';
import { expect, test } from 'vitest';
import { project_plan_note } from '../../project/project.ts';
import { project_listing, step_abilities } from './planning.ts';

const settings: InstanceSettings = {
	worker_concurrency: 1,
	default_workspace_run_limit: null,
	sandbox_adapter: 'docker-gvisor',
	sandbox_host: 'ssh://fixture',
	sandbox_image: 'node:24',
	sandbox_memory_mb: null,
	sandbox_cpus: null,
	sandbox_pids_limit: null,
	sandbox_max_running: null,
	sandbox_stop_waiting: true,
	sandbox_network: 'none',
	sandbox_allowed_hosts: [],
	attachment_count: 5,
	attachment_file_mb: 10,
};

const codemode =
	'- Reason, and run JavaScript with the codemode tool (QuickJS: no files, no network on its own).';

const no_shell =
	'- No shell or local files. External access is only through the service tools listed above, if any.';

const shell = (network: string) =>
	`- Run shell commands with tools.shell from a codemode script, in the run's own Linux sandbox (${network}).\n  ${project_plan_note}\n  The project is empty: this is the first run that saves to it.\n  The sandbox starts from the image node:24.`;

test('a run with no tools and no sandbox can only reason and run JavaScript', () => {
	expect(step_abilities([], null)).toBe(`${codemode}\n${no_shell}`);
});

test('classify is offered when the run has it', () => {
	expect(step_abilities(['classify'], null)).toBe(
		[
			codemode,
			'- Label or score data against questions with tools.classify from a codemode script. Ask one judgment per question, one a person could make at a glance; put in `state` only the fields that question needs; and make the decision in the script from the answers. A bool answer above 0.7 is yes, below 0.3 no, and in between unsettled. For one judgment over many rows (a CSV or JSON file in /work, read with tools.shell), pass the rows to tools.classify_rows rather than reading them one by one, ask for the ranking you need with order and limit, and use its order rather than re-ranking by hand.',
			no_shell,
		].join('\n'),
	);
});

test('service tools are named as scripts call them; other tools are not', () => {
	expect(
		step_abilities(
			['classify', 'connections_list', 'connection_request'],
			null,
		).split('\n')[2],
	).toBe(
		'- Use saved workspace service connections through Code Mode: tools.connections_list, tools.connection_request. Credentials stay in the worker or gateway. Discover connection IDs with connections_list when available; HTTP paths are relative to the saved endpoint. GitHub Git commands use the gateway and require shell. Mutations are not automatically replayed.',
	);
});

test.each([
	{ change: {}, network: 'no network' },
	{
		change: { sandbox_network: 'open' as const },
		network: 'open network',
	},
	{
		change: {
			sandbox_network: 'gateway' as const,
			sandbox_allowed_hosts: ['example.com', 'api.example.com'],
		},
		network: 'network only to: example.com, api.example.com',
	},
	{
		change: { sandbox_network: 'gateway' as const },
		network: 'no network except provider API calls by reference',
	},
])('a sandbox is described with its image and $network', (row) => {
	expect(step_abilities([], { ...settings, ...row.change })).toBe(
		`${codemode}\n${shell(row.network)}`,
	);
});

test('the images a sandbox can start from are listed with what a probe found', () => {
	const said = step_abilities([], settings, [
		{
			image: 'node:24',
			is_default: true,
			contents: 'Languages: node 24.1. Not installed: python3.',
		},
		{
			image: 'python:3.13-slim',
			is_default: false,
			contents: 'Languages: python3 3.13.1.',
		},
	]);

	expect(said).toContain(
		'  - node:24 (the default): Languages: node 24.1. Not installed: python3.',
	);
	expect(said).toContain(
		'  - python:3.13-slim: Languages: python3 3.13.1.',
	);
	expect(said).toContain('Set sandbox_image in define_workflow');
	expect(said).not.toContain('starts from the image node:24.');
});

test('a run without a sandbox is told of no images', () => {
	expect(
		step_abilities([], null, [
			{ image: 'node:24', is_default: true, contents: 'node' },
		]),
	).toBe(`${codemode}\n${no_shell}`);
});

test('the planner is shown the files the project holds', () => {
	const said = step_abilities(
		[],
		settings,
		[],
		[
			{ path: 'reported.json', size: 42 },
			{ path: 'reports/2026-12-01.md', size: 900 },
		],
	);

	expect(said).toContain(
		'  The project holds now:\n  - reported.json (42 bytes)\n  - reports/2026-12-01.md (900 bytes)',
	);
	expect(said).not.toContain('The project is empty');
});

test('a long project is listed up to 100 files, then counted', () => {
	const files = Array.from({ length: 103 }, (_, index) => ({
		path: `file-${index}.txt`,
		size: 1,
	}));

	const lines = project_listing(files).split('\n');

	expect(lines).toHaveLength(102);
	expect(lines.at(-2)).toBe('  - file-99.txt (1 bytes)');
	expect(lines.at(-1)).toBe('  and 3 more');
});

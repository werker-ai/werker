import type { InstanceSettings } from '@werkerai/db';
import { expect, test } from 'vitest';
import { step_abilities } from './planning.ts';

const settings: InstanceSettings = {
	worker_concurrency: 1,
	default_tenant_run_limit: null,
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
};

const codemode =
	'- Reason, and run JavaScript with the codemode tool (QuickJS: no files, no network on its own).';

const no_shell =
	'- No shell or local files. External access is only through the service tools listed above, if any.';

const shell = (network: string) =>
	`- Run shell commands with tools.shell from a codemode script, in the run's own Linux sandbox (image node:24; ${network}). Files under /work persist for the whole run and are shared by all steps.`;

test('a run with no tools and no sandbox can only reason and run JavaScript', () => {
	expect(step_abilities([], null)).toBe(`${codemode}\n${no_shell}`);
});

test('classify is offered when the run has it', () => {
	expect(step_abilities(['classify'], null)).toBe(
		[
			codemode,
			'- Label or score data against questions with tools.classify from a codemode script.',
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
		'- Use saved tenant service connections through Code Mode: tools.connections_list, tools.connection_request. Credentials stay in the worker or gateway. Discover connection IDs with connections_list when available; HTTP paths are relative to the saved endpoint. GitHub Git commands use the gateway and require shell. Mutations are not automatically replayed.',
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

import { expect, test } from 'vitest';
import type { SandboxSettings } from '../types.ts';
import { create_args, docker_gvisor } from './adapter.ts';

const settings: SandboxSettings = {
	image: 'node:22-alpine',
	memory_mb: null,
	cpus: null,
	pids_limit: null,
	network: 'none',
	allowed_hosts: [],
};

const run = {
	run_id: 'run-1',
	workspace_id: 'workspace-1',
	grant: null,
};

test('a sandbox with no network gets no gateway settings', () => {
	expect(create_args({ ...run, settings }, '')).toEqual([
		'run',
		'--detach',
		'--name',
		'werker-run-run-1',
		'--runtime=runsc',
		'--network',
		'none',
		'--label',
		'werker.run=run-1',
		'--label',
		'werker.workspace=workspace-1',
		'--workdir',
		'/work',
		'node:22-alpine',
		'sleep',
		'infinity',
	]);
});

test('limits become docker flags', () => {
	const args = create_args(
		{
			...run,
			settings: {
				...settings,
				memory_mb: 512,
				cpus: 2,
				pids_limit: 64,
			},
		},
		'',
	);

	expect(args.slice(13)).toEqual([
		'--memory',
		'512m',
		'--cpus',
		'2',
		'--pids-limit',
		'64',
		'node:22-alpine',
		'sleep',
		'infinity',
	]);
});

test('the gateway network names the gateway and passes the grant', () => {
	const args = create_args(
		{
			...run,
			settings: { ...settings, network: 'gateway' },
			grant: {
				token: 'token-1',
				connections: {
					github: { origin: 'https://api.github.com', key: 'key-1' },
				},
			},
		},
		'10.0.0.2',
	);

	expect(args.slice(5, 7)).toEqual(['--network', 'werker-sandboxes']);

	expect(args.slice(13, 15)).toEqual([
		'--add-host',
		'werker-gateway:10.0.0.2',
	]);
	expect(args).toContain('WERKER_RUN_TOKEN=token-1');
	expect(args).toContain('WERKER_CONNECTIONS=github');
	expect(args).toContain('HTTP_PROXY=http://werker-gateway:8080');
});

test('a sandbox on a Docker host has no preview address, and says so', async () => {
	expect(docker_gvisor.previews).toBe(false);

	const sandbox = docker_gvisor.open({
		host: { base_url: 'ssh://user@box', key: null },
		...run,
		settings,
	});

	await expect(sandbox.preview(3000, 60)).rejects.toThrow(
		'no address a preview can be opened at',
	);
});

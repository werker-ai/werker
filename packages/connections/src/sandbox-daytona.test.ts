import { execFileSync } from 'node:child_process';
import { expect, test, vi } from 'vitest';
import {
	daytona_adapter,
	type DaytonaClient,
} from './sandbox-daytona.ts';
import type { SandboxSettings } from './sandbox-types.ts';

type Remote = Awaited<ReturnType<DaytonaClient['get']>>;

const settings: SandboxSettings = {
	image: 'node:22-alpine',
	memory_mb: null,
	cpus: null,
	pids_limit: null,
	network: 'none',
	allowed_hosts: [],
};

const host = { base_url: 'https://app.daytona.io/api', key: 'key' };

const missing = () =>
	Object.assign(new Error('not found'), { statusCode: 404 });

/**
 * A Daytona with no sandboxes, whose sandboxes run each command with
 * this machine's `sh`: the wrapper is exercised for real.
 */
function fake_daytona() {
	const remotes = new Map<string, Remote>();
	const commands: string[] = [];
	const started: string[] = [];

	const client = {
		create: vi.fn<DaytonaClient['create']>(async (params) => {
			const remote: Remote = {
				name: params.name,
				state: 'started',
				labels: params.labels,
				async start() {
					started.push(params.name);
					remote.state = 'started';
				},
				async stop() {
					remote.state = 'stopped';
				},
				async delete() {
					remotes.delete(params.name);
				},
				process: {
					async executeCommand(command, cwd) {
						commands.push(command);

						// /work is the sandbox's own; it is not made here.
						if (!cwd) return { exitCode: 0, result: '' };

						return {
							exitCode: 0,
							result: execFileSync('sh', ['-c', command], {
								encoding: 'utf8',
							}),
						};
					},
				},
			};

			remotes.set(params.name, remote);

			return remote;
		}),
		get: vi.fn<DaytonaClient['get']>(async (name) => {
			const remote = remotes.get(name);

			if (!remote) throw missing();

			return remote;
		}),
		async *list() {
			yield* remotes.values();
		},
	} satisfies DaytonaClient;

	return { client, remotes, commands, started };
}

const open = (
	client: DaytonaClient,
	run_id: string,
	changed: Partial<SandboxSettings> = {},
) =>
	daytona_adapter(() => client).open({
		host,
		run_id,
		tenant_id: 'tenant',
		settings: { ...settings, ...changed },
		grant: null,
	});

test('a command reports its own exit code, stdout and stderr', async () => {
	const { client, commands } = fake_daytona();
	const sandbox = open(client, 'run-1');

	expect(
		await sandbox.shell(
			`printf 'it'"'"'s out'; echo oops >&2; exit 3`,
		),
	).toEqual({ stdout: "it's out", stderr: 'oops\n', exit_code: 3 });
	expect(commands[0]).toBe('mkdir -p /work');
	// The command travels as base64, never as shell text.
	expect(commands[1]).not.toContain('oops');
});

test('a sandbox is created once, without a network by default, and never stops itself', async () => {
	const { client } = fake_daytona();
	const sandbox = open(client, 'run-1');

	await sandbox.shell('true');
	await sandbox.shell('true');

	expect(client.create).toHaveBeenCalledOnce();
	expect(client.create.mock.calls[0]?.[0]).toMatchObject({
		name: 'werker-run-run-1',
		image: 'node:22-alpine',
		labels: { 'werker.run': 'run-1', 'werker.tenant': 'tenant' },
		autoStopInterval: 0,
		networkBlockAll: true,
	});
	expect(client.create.mock.calls[0]?.[0]).not.toHaveProperty(
		'resources',
	);
});

test('allowed sites and limits become Daytona’s own', async () => {
	const { client } = fake_daytona();

	await open(client, 'run-1', {
		network: 'gateway',
		allowed_hosts: ['registry.npmjs.org', '.example.com'],
		cpus: 0.5,
		memory_mb: 1536,
	}).shell('true');

	const created = client.create.mock.calls[0]?.[0];

	expect(created).toMatchObject({
		domainAllowList: 'registry.npmjs.org,example.com,*.example.com',
		resources: { cpu: 1, memory: 2 },
	});
	expect(created).not.toHaveProperty('networkBlockAll');
});

test('an open network leaves Daytona’s own default', async () => {
	const { client } = fake_daytona();

	await open(client, 'run-1', { network: 'open' }).shell('true');

	const created = client.create.mock.calls[0]?.[0];

	expect(created).not.toHaveProperty('networkBlockAll');
	expect(created).not.toHaveProperty('domainAllowList');
});

test('a restarted worker finds the run’s sandbox and starts it if stopped', async () => {
	const { client, remotes, started } = fake_daytona();

	await open(client, 'run-1').shell('true');
	await remotes.get('werker-run-run-1')?.stop();
	await open(client, 'run-1').shell('true');

	expect(client.create).toHaveBeenCalledOnce();
	expect(started).toEqual(['werker-run-run-1']);
});

test('stop keeps the sandbox, destroy deletes it, and a missing one counts as deleted', async () => {
	const { client, remotes } = fake_daytona();
	const sandbox = open(client, 'run-1');

	// Never created: nothing to stop.
	await sandbox.stop();
	expect(client.get).not.toHaveBeenCalled();

	await sandbox.shell('true');
	await sandbox.stop();
	expect(remotes.get('werker-run-run-1')?.state).toBe('stopped');

	await sandbox.destroy();
	expect(remotes.size).toBe(0);
	await expect(sandbox.destroy()).resolves.toBeUndefined();
});

test('the sweep lists this install’s sandboxes and removes one by run', async () => {
	const { client, remotes } = fake_daytona();
	const adapter = daytona_adapter(() => client);

	await open(client, 'run-1').shell('true');

	expect(await adapter.list(host)).toEqual({
		sandboxes: [
			{
				run_id: 'run-1',
				tenant_id: 'tenant',
				name: 'werker-run-run-1',
			},
		],
		grants: [],
	});

	await adapter.remove(host, 'run-1');
	expect(remotes.size).toBe(0);
});

test('an aborted command rejects', async () => {
	const { client } = fake_daytona();
	const stopped = new AbortController();

	stopped.abort(new Error('stopped'));

	await expect(
		open(client, 'run-1').shell('true', stopped.signal),
	).rejects.toThrow('stopped');
});

test('without a key nothing is attempted, and the check says why', async () => {
	const connect = vi.fn();
	const adapter = daytona_adapter(connect);

	await expect(
		adapter.info({ base_url: host.base_url, key: null }),
	).rejects.toThrow(/API key/);
	expect(connect).not.toHaveBeenCalled();
});

test('the host check passes with a working key and has no size to report', async () => {
	const { client } = fake_daytona();

	expect(await daytona_adapter(() => client).info(host)).toEqual({
		cpus: null,
		memory_mb: null,
	});
});

test('says when the sandbox is created, stopped, started again and deleted, and not when it is only found', async () => {
	const { client } = fake_daytona();
	const changes: string[] = [];

	const open_recording = () =>
		daytona_adapter(() => client).open({
			host,
			run_id: 'run-1',
			tenant_id: 'tenant',
			settings,
			grant: null,
			on_change: (change) => changes.push(change),
		});

	const first = open_recording();

	await first.shell('true');
	// A restarted worker finds it running: nothing changed.
	await open_recording().shell('true');
	await first.stop();

	const second = open_recording();

	await second.shell('true');
	await second.destroy();

	expect(changes).toEqual([
		'created',
		'stopped',
		'started',
		'deleted',
	]);

	// A run that never used its sandbox has none to report deleted.
	const unused: string[] = [];

	await daytona_adapter(() => client)
		.open({
			host,
			run_id: 'run-2',
			tenant_id: 'tenant',
			settings,
			grant: null,
			on_change: (change) => unused.push(change),
		})
		.destroy();
	expect(unused).toEqual([]);
});

test('a sandbox Daytona is still deleting is neither listed for the sweep nor used again', async () => {
	const { client, remotes } = fake_daytona();
	const adapter = daytona_adapter(() => client);

	await open(client, 'run-1').shell('true');

	const remote = remotes.get('werker-run-run-1');

	if (remote) remote.state = 'destroying';

	expect((await adapter.list(host)).sandboxes).toEqual([]);
	// Nothing to delete: it is already going.
	await adapter.remove(host, 'run-1');
	expect(remotes.size).toBe(1);
});

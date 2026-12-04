import { execFileSync } from 'node:child_process';
import { expect, test, vi } from 'vitest';
import { daytona_adapter, type DaytonaClient } from './daytona.ts';
import type { SandboxGrant, SandboxSettings } from './types.ts';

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

	/** Secrets by ID: name, value and the hosts it may go to. */
	const secrets = new Map<
		string,
		{ name: string; value: string; hosts: string[] }
	>();

	let next_secret = 1;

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
				async getSignedPreviewUrl(port, seconds) {
					return {
						url: `https://${port}-token.preview.example/?for=${seconds}`,
					};
				},
				fs: { uploadFile: vi.fn(async () => {}) },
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
		secret: {
			create: vi.fn<DaytonaClient['secret']['create']>(
				async ({ name, value, hosts }) => {
					const id = `sec-${next_secret++}`;

					secrets.set(id, { name, value, hosts });

					return { id, name };
				},
			),
			// Daytona's name filter matches partly.
			list: vi.fn<DaytonaClient['secret']['list']>(
				async ({ name }) => ({
					items: [...secrets].flatMap(([id, one]) =>
						one.name.includes(name) ? [{ id, name: one.name }] : [],
					),
					nextCursor: null,
				}),
			),
			update: vi.fn<DaytonaClient['secret']['update']>(
				async (id, { value }) => {
					const one = secrets.get(id);

					if (!one) throw missing();
					one.value = value;

					return { id };
				},
			),
			delete: vi.fn<DaytonaClient['secret']['delete']>(async (id) => {
				if (!secrets.delete(id)) throw missing();
			}),
		},
	} satisfies DaytonaClient;

	return { client, remotes, commands, started, secrets };
}

const open = (
	client: DaytonaClient,
	run_id: string,
	changed: Partial<SandboxSettings> = {},
) =>
	daytona_adapter(() => client).open({
		host,
		run_id,
		workspace_id: 'workspace',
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
		labels: {
			'werker.run': 'run-1',
			'werker.workspace': 'workspace',
		},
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
				workspace_id: 'workspace',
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
			workspace_id: 'workspace',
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
			workspace_id: 'workspace',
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

const conflict = () =>
	Object.assign(new Error('exists'), { statusCode: 409 });

/** Opens a run's sandbox and records what it says changed. */
function open_recording(client: DaytonaClient, run_id = 'run-1') {
	const changes: string[] = [];

	const sandbox = daytona_adapter(() => client).open({
		host,
		run_id,
		workspace_id: 'workspace',
		settings,
		grant: null,
		on_change: (change) => changes.push(change),
	});

	return { sandbox, changes };
}

test('the sandbox is named after the run and takes no key references', () => {
	const { client } = fake_daytona();
	const adapter = daytona_adapter(() => client);

	expect(adapter.key_references).toBe(false);
	expect(open(client, 'run-1').name).toBe('werker-run-run-1');
	// Nothing is asked of Daytona until the first command.
	expect(client.get).not.toHaveBeenCalled();
});

test('the create request is exactly the run’s name, image, labels, limits and timeout', async () => {
	const { client } = fake_daytona();

	await open(client, 'run-1').shell('true');

	expect(client.create.mock.calls).toEqual([
		[
			{
				name: 'werker-run-run-1',
				image: 'node:22-alpine',
				labels: {
					'werker.scope': 'werker',
					'werker.run': 'run-1',
					'werker.workspace': 'workspace',
				},
				envVars: { WERKER_RUN_ID: 'run-1' },
				autoStopInterval: 0,
				networkBlockAll: true,
			},
			{ timeout: 600 },
		],
	]);
});

test('commands run in /work with no time limit, after /work is made with no directory', async () => {
	const { client, remotes } = fake_daytona();
	const calls: unknown[][] = [];
	const create = client.create.getMockImplementation();

	client.create.mockImplementationOnce(async (params, options) => {
		const remote = await create!(params, options);
		const { process } = remote;

		remote.process = {
			async executeCommand(...args) {
				calls.push(args);

				return process.executeCommand(...args);
			},
		};

		return remote;
	});

	const sandbox = open(client, 'run-1');

	await sandbox.shell('true');

	expect(remotes.size).toBe(1);
	expect(calls).toEqual([
		['mkdir -p /work'],
		[
			expect.stringMatching(/^sh -c 'echo \S+ \| base64 -d \| sh'$/),
			'/work',
			undefined,
			0,
		],
	]);
});

test('a stopped sandbox is started with a two-minute limit', async () => {
	const { client, remotes } = fake_daytona();

	await open(client, 'run-1').shell('true');

	const remote = remotes.get('werker-run-run-1')!;
	const start = vi.spyOn(remote, 'start');

	await remote.stop();
	await open(client, 'run-1').shell('true');

	expect(start.mock.calls).toEqual([[120]]);
});

test('a sandbox another claim of the run created first is used, and reported created', async () => {
	const { client } = fake_daytona();
	const create = client.create.getMockImplementation();

	client.create.mockImplementationOnce(async (params, options) => {
		await create!(params, options);
		throw conflict();
	});

	const { sandbox, changes } = open_recording(client);

	expect(await sandbox.shell('echo hi')).toEqual({
		stdout: 'hi\n',
		stderr: '',
		exit_code: 0,
	});
	expect(client.create).toHaveBeenCalledOnce();
	expect(changes).toEqual(['created']);
});

test('a failed create is thrown as it is, reports nothing, and the next command tries again', async () => {
	const { client, commands } = fake_daytona();
	const refused = new Error('quota');

	client.create
		.mockRejectedValueOnce(refused)
		// A conflict with no sandbox to find is a failure too.
		.mockRejectedValueOnce(conflict());

	const { sandbox, changes } = open_recording(client);

	await expect(sandbox.shell('true')).rejects.toBe(refused);
	await expect(sandbox.shell('true')).rejects.toThrow('exists');
	expect(changes).toEqual([]);
	expect(commands).toEqual([]);

	expect((await sandbox.shell('true')).exit_code).toBe(0);
	expect(client.create).toHaveBeenCalledTimes(3);
	expect(changes).toEqual(['created']);
});

test('a sandbox whose /work cannot be made fails after it is reported created', async () => {
	const { client } = fake_daytona();
	const create = client.create.getMockImplementation();

	client.create.mockImplementationOnce(async (params, options) => {
		const remote = await create!(params, options);

		remote.process.executeCommand = async () => ({
			exitCode: 1,
			result: ' read-only file system\n',
		});

		return remote;
	});

	const { sandbox, changes } = open_recording(client);

	await expect(sandbox.shell('true')).rejects.toThrow(
		'sandbox create failed: /work: read-only file system',
	);
	expect(changes).toEqual(['created']);

	// The sandbox is found the next time, so it is not created again.
	await expect(sandbox.shell('true')).rejects.toThrow(
		'sandbox create failed',
	);
	expect(client.create).toHaveBeenCalledOnce();
	expect(changes).toEqual(['created']);
});

test('reading a file runs the read script with the path as an argument and reports a refusal', async () => {
	const { client, commands } = fake_daytona();
	const sandbox = open(client, 'run-1');

	await expect(
		sandbox.read_file("no such 'file'.txt", 10),
	).rejects.toThrow("no such 'file'.txt does not exist.");
	expect(commands).toHaveLength(2);
	expect(commands[1]).not.toContain('no such');
});

test('a reply the wrapper never finished is returned as the error', async () => {
	const { client } = fake_daytona();
	const create = client.create.getMockImplementation();

	client.create.mockImplementationOnce(async (params, options) => {
		const remote = await create!(params, options);

		remote.process.executeCommand = async (_command, cwd) =>
			cwd
				? { exitCode: 0, result: 'killed' }
				: { exitCode: 0, result: '' };

		return remote;
	});

	expect(await open(client, 'run-1').shell('true')).toEqual({
		stdout: '',
		stderr: 'killed',
		exit_code: 1,
	});
});

test('one client is built per key and kept while the key is the same', async () => {
	const { client } = fake_daytona();
	const connect = vi.fn(() => client);
	const adapter = daytona_adapter(connect);

	await adapter.info(host);
	await adapter.list(host);
	await adapter.remove(host, 'run-1');
	expect(connect.mock.calls).toEqual([['key']]);

	await adapter.info({ ...host, key: 'other' });
	expect(connect.mock.calls).toEqual([['key'], ['other']]);
});

test('without a key a command fails with the reason and can be retried', async () => {
	const { client } = fake_daytona();

	const sandbox = daytona_adapter(() => client).open({
		host: { base_url: host.base_url, key: null },
		run_id: 'run-1',
		workspace_id: 'workspace',
		settings,
		grant: null,
	});

	await expect(sandbox.shell('true')).rejects.toThrow(
		'Daytona needs an API key: add one in Admin → Sandboxes.',
	);
	await expect(sandbox.destroy()).rejects.toThrow(/API key/);
});

test('the sweep asks for this install’s sandboxes and skips ones without a run or workspace', async () => {
	const { client, remotes } = fake_daytona();
	const list = vi.spyOn(client, 'list');

	await open(client, 'run-1').shell('true');

	const remote = remotes.get('werker-run-run-1')!;

	remotes.set('stray', { ...remote, name: 'stray', labels: {} });
	remotes.set('no-workspace', {
		...remote,
		name: 'no-workspace',
		labels: { 'werker.run': 'run-9' },
	});

	const adapter = daytona_adapter(() => client);

	expect((await adapter.list(host)).sandboxes).toEqual([
		{
			run_id: 'run-1',
			workspace_id: 'workspace',
			name: 'werker-run-run-1',
		},
	]);
	await adapter.info(host);
	expect(list.mock.calls).toEqual([
		[{ labels: { 'werker.scope': 'werker' } }],
		[{ labels: { 'werker.scope': 'werker' } }],
	]);
});

test('destroy waits for a create in progress, then deletes what it made', async () => {
	const { client, remotes } = fake_daytona();
	const { sandbox, changes } = open_recording(client);
	const running = sandbox.shell('true');

	await sandbox.destroy();
	await running;

	expect(remotes.size).toBe(0);
	expect(changes).toEqual(['created', 'deleted']);
});

test('a preview is Daytona’s signed address for the port, good for the time asked', async () => {
	const { client } = fake_daytona();
	const sandbox = open(client, 'run-preview');

	expect(daytona_adapter(() => client).previews).toBe(true);
	expect(await sandbox.preview(3000, 1800)).toBe(
		'https://3000-token.preview.example/?for=1800',
	);
	// Asking for the address created the sandbox.
	expect(client.create).toHaveBeenCalledTimes(1);
});

/** A grant whose Git connections hold these tokens. */
const git_grant = (...tokens: string[]): SandboxGrant => ({
	token: 'run-token',
	connections: Object.fromEntries(
		tokens.map((key, index) => [
			`connection-${index}`,
			{
				origin: 'https://api.github.com',
				key,
				git: {
					origin: 'https://github.com',
					repositories: [],
					expires_at: Date.now() + 30_000,
				},
			},
		]),
	),
});

const open_with = (
	client: DaytonaClient,
	run_id: string,
	grant: SandboxGrant | null,
) =>
	daytona_adapter(() => client).open({
		host,
		run_id,
		workspace_id: 'workspace',
		settings: { ...settings, network: 'open' },
		grant,
	});

test('a run given a GitHub token mounts a Secret allowed only for GitHub as GH_TOKEN', async () => {
	const { client, secrets } = fake_daytona();

	await open_with(client, 'run-1', git_grant('ghs_first')).shell(
		'true',
	);

	expect([...secrets.values()]).toEqual([
		{
			name: 'werker-run-run-1-github',
			value: 'ghs_first',
			hosts: ['github.com', 'api.github.com'],
		},
	]);
	expect(client.create.mock.calls[0]?.[0].secrets).toEqual({
		GH_TOKEN: 'werker-run-run-1-github',
	});
});

test('a refresh writes a new token once; a grant with none leaves one GitHub refuses; delete and sweep remove it', async () => {
	const { client, secrets } = fake_daytona();
	const sandbox = open_with(client, 'run-1', git_grant('ghs_first'));

	await sandbox.shell('true');
	await sandbox.refresh_grant(git_grant('ghs_second'));
	await sandbox.refresh_grant(git_grant('ghs_second'));
	expect([...secrets.values()][0]?.value).toBe('ghs_second');
	expect(client.secret.update).toHaveBeenCalledTimes(1);

	await sandbox.refresh_grant(git_grant());
	expect([...secrets.values()][0]?.value).toBe(
		`ghs_${'0'.repeat(36)}`,
	);

	await sandbox.destroy();
	expect(secrets.size).toBe(0);

	await open_with(client, 'run-2', git_grant('ghs_third')).shell(
		'true',
	);
	await daytona_adapter(() => client).remove(host, 'run-2');
	expect(secrets.size).toBe(0);
});

test('a run with no Git token gets no Secret and makes no Secret calls', async () => {
	const { client } = fake_daytona();
	const sandbox = open_with(client, 'run-1', null);

	await sandbox.shell('true');
	await sandbox.destroy();

	expect(client.create.mock.calls[0]?.[0]).not.toHaveProperty(
		'secrets',
	);
	expect(client.secret.create).not.toHaveBeenCalled();
	expect(client.secret.list).not.toHaveBeenCalled();
});

test('the run’s Secret is found by its exact name, not a longer one the filter also matches', async () => {
	const { client, secrets } = fake_daytona();

	await client.secret.create({
		name: 'werker-run-run-1-github-old',
		value: 'other run',
		hosts: [],
	});

	await open_with(client, 'run-1', git_grant('ghs_first')).shell(
		'true',
	);
	await daytona_adapter(() => client).remove(host, 'run-1');

	expect([...secrets.values()].map((one) => one.name)).toEqual([
		'werker-run-run-1-github-old',
	]);
});

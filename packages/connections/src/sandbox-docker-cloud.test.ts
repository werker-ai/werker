import { docker_cloud_size, type JsonValue } from '@werkerai/domain';
import { spawnSync } from 'node:child_process';
import * as v from 'valibot';
import { expect, test } from 'vitest';
import {
	docker_cloud_adapter,
	type DockerCloudRequest,
} from './sandbox-docker-cloud.ts';
import { check_file_script } from './sandbox-files.ts';
import type {
	SandboxChange,
	SandboxSettings,
} from './sandbox-types.ts';

const settings: SandboxSettings = {
	image: 'node:22-alpine',
	memory_mb: null,
	cpus: null,
	pids_limit: null,
	network: 'none',
	allowed_hosts: [],
};

const host = {
	base_url: 'https://connect.docker.test/sandboxes',
	key: 'someone:dckr_pat_secret',
};

/** What the adapter sends to create a sandbox. */
const create_schema = v.object({
	displayName: v.string(),
	imageRef: v.optional(v.string()),
	resources: v.optional(
		v.object({ cpus: v.number(), memoryMib: v.number() }),
	),
	labels: v.optional(v.record(v.string(), v.string())),
	networkPolicies: v.optional(
		v.array(
			v.object({
				mode: v.string(),
				allowNetworks: v.optional(v.array(v.string())),
				denyNetworks: v.optional(v.array(v.string())),
			}),
		),
	),
	features: v.optional(
		v.object({
			timeouts: v.object({
				timeout: v.string(),
				onTimeout: v.string(),
			}),
		}),
	),
});

const sign_in_schema = v.object({ secret: v.string() });
const command_schema = v.object({ cmd: v.array(v.string()) });

type Stored = {
	name: string;
	display_name: string;
	version: number;
	body: v.InferOutput<typeof create_schema>;
	core: {
		status: string;
		labels: Record<string, string>;
		endpoint: { uri: string };
	};
};

const json = (
	status: number,
	body: JsonValue,
	headers: Record<string, string> = {},
) =>
	new Response(body === null ? null : JSON.stringify(body), {
		status,
		headers,
	});

const etag = (stored: Stored) => `"v${stored.version}"`;

const view = (stored: Stored) => ({
	name: stored.name,
	displayName: stored.display_name,
	core: stored.core,
});

/**
 * A Docker with no sandboxes, whose sandboxes run each command on this
 * machine: the wrapper is exercised for real.
 */
function fake_docker(account_allows: string[] = ['**']) {
	const stored = new Map<string, Stored>();
	const calls: { method: string; url: string }[] = [];
	const commands: string[][] = [];
	const files = new Map<string, Buffer>();
	const results = new Map<string, ReturnType<typeof spawnSync>>();
	const signals: string[] = [];
	const state = { hold: false };
	let sign_ins = 0;
	let next = 1;

	const by_path = (path: string) =>
		[...stored.values()].find((one) =>
			path.startsWith(`/v1/${one.name}`),
		);

	/** A sandbox's own endpoint: commands and files. */
	const endpoint = (url: URL, body: string) => {
		if (url.pathname === '/v1/files/content') {
			const file = files.get(url.searchParams.get('path') ?? '');

			return file
				? new Response(new Uint8Array(file), { status: 200 })
				: json(404, { code: 'notFound', message: 'path not found' });
		}

		if (url.pathname.endsWith('/signal')) {
			signals.push(url.pathname);

			return json(200, {});
		}

		if (url.pathname.endsWith('/output')) {
			const ran = results.get(
				url.pathname.slice('/v1/'.length, -'/output'.length),
			);

			// A command still running has nothing new to report.
			if (!ran || state.hold)
				return json(200, { chunks: [], nextResumeFrom: '0' });

			return json(200, {
				chunks: [
					{ stream: 'stdout', data: ran.stdout.toString('base64') },
					{ stream: 'stderr', data: ran.stderr.toString('base64') },
				],
				nextResumeFrom: '2',
				// Docker leaves a zero exit code out.
				exited: ran.status ? { exitCode: ran.status } : {},
			});
		}

		const { cmd } = v.parse(command_schema, JSON.parse(body));

		commands.push(cmd);

		// A command started to be polled: /work is not made here, so it
		// runs where the tests do.
		if (url.pathname === '/v1/processes') {
			const name = `processes/proc-${next++}`;

			results.set(
				name,
				spawnSync(cmd[0] ?? 'false', cmd.slice(1), {
					maxBuffer: 64 * 1024 * 1024,
				}),
			);

			return json(201, { name, state: 'running' });
		}

		// /work is the sandbox's own; it is not made here.
		if (cmd[2] !== check_file_script) return json(200, {});

		return files.has(cmd[4] ?? '')
			? json(200, {
					stdout: Buffer.from(`${cmd[4]}\n`).toString('base64'),
				})
			: json(200, { exitCode: 3 });
	};

	const create = (body: string) => {
		const made = v.parse(create_schema, JSON.parse(body));

		if (
			[...stored.values()].some(
				(one) => one.display_name === made.displayName,
			)
		)
			return json(409, {
				code: 'alreadyExists',
				message: `sandbox with name "${made.displayName}" already exists`,
			});

		const uid = `sbx_${next++}`;

		const one: Stored = {
			name: `sandboxes/${uid}`,
			display_name: made.displayName,
			version: 1,
			body: made,
			core: {
				status: 'running',
				labels: made.labels ?? {},
				endpoint: { uri: `https://${uid}.sbx.test` },
			},
		};

		stored.set(one.name, one);

		return json(201, view(one), { etag: etag(one) });
	};

	const request: DockerCloudRequest = async (address, init) => {
		const url = new URL(address);
		const { method, headers } = init;
		const body = init.body ?? '';

		calls.push({ method, url: address });

		if (url.host === 'hub.docker.com') {
			sign_ins++;

			return v.parse(sign_in_schema, JSON.parse(body)).secret ===
				'dckr_pat_secret'
				? json(200, { access_token: 'api-token' })
				: json(401, { message: 'unauthorized' });
		}

		if (url.host.endsWith('.sbx.test')) {
			return headers.authorization === 'Bearer endpoint-token'
				? endpoint(url, body)
				: json(401, { message: 'Unauthorized' });
		}

		if (headers.authorization !== 'Bearer api-token')
			return json(401, { message: 'Unauthorized' });

		const path = url.pathname.replace('/sandboxes/v1', '/v1');

		if (path === '/v1/network-policies') {
			return json(200, {
				effective: {
					mode: 'denyAll',
					allowNetworks: account_allows.map((network) => ({
						layer: 'default',
						network,
					})),
				},
			});
		}

		if (path === '/v1/sandboxes' && method === 'GET') {
			const filter = url.searchParams.get('filter');

			return json(200, {
				sandboxes: [...stored.values()].flatMap((one) =>
					!filter || filter === `display_name=${one.display_name}`
						? [view(one)]
						: [],
				),
			});
		}

		if (path === '/v1/sandboxes') return create(body);

		const one = by_path(path);

		if (!one)
			return json(404, {
				code: 'notFound',
				message: 'Sandbox not found',
			});

		const action = path.slice(`/v1/${one.name}`.length);

		if (action === '/endpoint-credentials') {
			return json(200, {
				token: 'endpoint-token',
				expireTime: new Date(Date.now() + 300_000).toISOString(),
			});
		}

		if (method === 'GET')
			return json(200, view(one), { etag: etag(one) });

		if (headers['if-match'] !== etag(one))
			return json(412, { message: 'etag_mismatch' });

		one.version++;

		if (method === 'DELETE') {
			stored.delete(one.name);

			return json(204, null);
		}

		one.core.status = action === '/stop' ? 'stopped' : 'running';

		return json(200, view(one), { etag: etag(one) });
	};

	return {
		request,
		stored,
		calls,
		commands,
		files,
		signals,
		state,
		sign_ins: () => sign_ins,
		created: () => [...stored.values()].map((one) => one.body),
		creates: () =>
			calls.filter(
				(call) =>
					call.method === 'POST' &&
					call.url.endsWith('/v1/sandboxes'),
			).length,
	};
}

const open = (
	docker: ReturnType<typeof fake_docker>,
	run_id: string,
	changed: Partial<SandboxSettings> = {},
	on_change: (change: SandboxChange) => void = () => {},
) =>
	docker_cloud_adapter(docker.request).open({
		host,
		run_id,
		tenant_id: 'tenant',
		settings: { ...settings, ...changed },
		grant: null,
		on_change,
	});

test('a command reports its own exit code, stdout and stderr', async () => {
	const docker = fake_docker();
	const sandbox = open(docker, 'run-1');

	expect(
		await sandbox.shell(
			`printf 'it'"'"'s out'; echo oops >&2; exit 3`,
		),
	).toEqual({ stdout: "it's out", stderr: 'oops\n', exit_code: 3 });
	expect(docker.commands[0]).toEqual(['mkdir', '-p', '/work']);
	// The command is an argument, never part of the script that runs it.
	expect(docker.commands[1]?.[2]).not.toContain('oops');
});

test('a command that leaves a process running still returns, and long output is cut', async () => {
	const docker = fake_docker();
	const sandbox = open(docker, 'run-1');

	expect(await sandbox.shell('sleep 2 & echo started')).toEqual({
		stdout: 'started\n',
		stderr: '',
		exit_code: 0,
	});

	const long = await sandbox.shell(
		'head -c 4000000 /dev/zero | tr "\\0" a',
	);

	expect(long.stdout).toHaveLength(3 * 1024 * 1024);
	expect(long.stderr).toContain('[output cut at 3145728 bytes]');
});

test('a sandbox is created once, with every site denied by default, in the smallest size, and stops after a day', async () => {
	const docker = fake_docker();
	const sandbox = open(docker, 'run-1');

	await sandbox.shell('true');
	await sandbox.shell('true');

	expect(docker.creates()).toBe(1);
	expect(docker.sign_ins()).toBe(1);
	expect(docker.created()[0]).toEqual({
		displayName: 'werker-run-run-1',
		imageRef: 'node:22-alpine',
		resources: { cpus: 1, memoryMib: 2048 },
		labels: {
			'werker.scope': 'werker',
			'werker.run': 'run-1',
			'werker.tenant': 'tenant',
		},
		networkPolicies: [{ mode: 'denyAll', denyNetworks: ['**'] }],
		features: { timeouts: { timeout: '86400s', onTimeout: 'stop' } },
	});
});

test('limits pick the smallest size Docker sells that covers them', () => {
	expect(docker_cloud_size({ cpus: null, memory_mb: null })).toEqual({
		name: 'Micro',
		cpus: 1,
		memory_mb: 2048,
	});
	expect(
		docker_cloud_size({ cpus: 0.5, memory_mb: 3000 }),
	).toMatchObject({ cpus: 2, memory_mb: 4096 });
	expect(
		docker_cloud_size({ cpus: 3, memory_mb: 512 }),
	).toMatchObject({
		cpus: 4,
		memory_mb: 8192,
	});
	expect(
		docker_cloud_size({ cpus: 64, memory_mb: null }),
	).toMatchObject({ cpus: 16, memory_mb: 32_768 });
});

test('allowed sites become Docker’s own when the account denies the rest', async () => {
	const docker = fake_docker([]);

	await open(docker, 'run-1', {
		network: 'gateway',
		allowed_hosts: ['registry.npmjs.org', '.example.com'],
	}).shell('true');

	expect(docker.created()[0]?.networkPolicies).toEqual([
		{
			mode: 'denyAll',
			allowNetworks: [
				'registry.npmjs.org',
				'example.com',
				'**.example.com',
			],
		},
	]);
});

test('an open network sends no policy of its own and does not read the account’s', async () => {
	const docker = fake_docker(['**']);

	await open(docker, 'run-1', { network: 'open' }).shell('true');

	expect(docker.created()[0]?.networkPolicies).toEqual([]);
	expect(
		docker.calls.some((call) =>
			call.url.endsWith('/network-policies'),
		),
	).toBe(false);
});

test('allowed sites are refused while the account allows every site', async () => {
	const docker = fake_docker(['**']);

	await expect(
		open(docker, 'run-1', {
			network: 'gateway',
			allowed_hosts: ['registry.npmjs.org'],
		}).shell('true'),
	).rejects.toThrow(/policy init deny-all/);
	expect(docker.creates()).toBe(0);
});

test('a restarted worker finds the run’s sandbox and starts it if stopped', async () => {
	const docker = fake_docker();
	const changes: string[] = [];
	const record = (change: SandboxChange) => changes.push(change);
	const first = open(docker, 'run-1', {}, record);

	await first.shell('true');
	// A restarted worker finds it running: nothing changed.
	await open(docker, 'run-1', {}, record).shell('true');
	await first.stop();
	expect([...docker.stored.values()][0]?.core.status).toBe('stopped');

	const second = open(docker, 'run-1', {}, record);

	await second.shell('true');
	expect([...docker.stored.values()][0]?.core.status).toBe('running');
	await second.destroy();

	expect(docker.creates()).toBe(1);
	expect(docker.stored.size).toBe(0);
	expect(changes).toEqual([
		'created',
		'stopped',
		'started',
		'deleted',
	]);
});

test('a run whose sandbox another worker created first uses that one', async () => {
	const docker = fake_docker();
	const changes: string[] = [];

	await open(docker, 'run-1').shell('true');

	// This worker looks before the other's create is listed.
	let hidden = true;

	const racing: DockerCloudRequest = async (address, init) => {
		if (hidden && address.includes('filter=')) {
			hidden = false;

			return json(200, { sandboxes: [] });
		}

		return docker.request(address, init);
	};

	await docker_cloud_adapter(racing)
		.open({
			host,
			run_id: 'run-1',
			tenant_id: 'tenant',
			settings,
			grant: null,
			on_change: (change) => changes.push(change),
		})
		.shell('true');

	expect(docker.stored.size).toBe(1);
	expect(changes).toEqual([]);
});

test('a never-used sandbox has nothing to stop or delete, and a missing one counts as deleted', async () => {
	const docker = fake_docker();
	const changes: string[] = [];

	const sandbox = open(docker, 'run-1', {}, (change) =>
		changes.push(change),
	);

	await sandbox.stop();
	expect(docker.calls).toEqual([]);

	await sandbox.destroy();
	await expect(sandbox.destroy()).resolves.toBeUndefined();
	expect(changes).toEqual([]);
});

test('a file is checked in the sandbox, then read whole through Docker’s files API', async () => {
	const docker = fake_docker();
	const sandbox = open(docker, 'run-1');
	const bytes = Buffer.from([0, 1, 2, 255]);

	docker.files.set('/work/out.bin', bytes);

	expect(await sandbox.read_file('/work/out.bin', 100)).toEqual({
		path: '/work/out.bin',
		content: bytes,
	});
	await expect(sandbox.read_file('/work/none', 100)).rejects.toThrow(
		'/work/none does not exist.',
	);
});

test('the sweep lists this install’s sandboxes and removes one by run', async () => {
	const docker = fake_docker();
	const adapter = docker_cloud_adapter(docker.request);

	await open(docker, 'run-1').shell('true');

	// Someone else's sandbox on the same account is left alone.
	await docker.request(`${host.base_url}/v1/sandboxes`, {
		method: 'POST',
		headers: { authorization: 'Bearer api-token' },
		body: JSON.stringify({ displayName: 'not-werker' }),
	});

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
	expect(
		[...docker.stored.values()].map((one) => one.display_name),
	).toEqual(['not-werker']);
});

test('a sandbox Docker is still deleting is neither listed for the sweep nor used again', async () => {
	const docker = fake_docker();
	const adapter = docker_cloud_adapter(docker.request);

	await open(docker, 'run-1').shell('true');

	const stored = [...docker.stored.values()][0];

	if (stored) stored.core.status = 'deleting';

	expect((await adapter.list(host)).sandboxes).toEqual([]);
	// Nothing to delete: it is already going.
	await adapter.remove(host, 'run-1');
	expect(docker.stored.size).toBe(1);
});

test('an aborted command rejects, and one already running is killed', async () => {
	const docker = fake_docker();
	const before = new AbortController();

	before.abort(new Error('stopped'));

	await expect(
		open(docker, 'run-1').shell('true', before.signal),
	).rejects.toThrow('stopped');
	expect(docker.signals).toEqual([]);

	const during = new AbortController();

	docker.state.hold = true;
	setTimeout(() => during.abort(new Error('stopped later')), 50);

	await expect(
		open(docker, 'run-1').shell('true', during.signal),
	).rejects.toThrow('stopped later');
	expect(docker.signals).toHaveLength(1);
});

test('without a Docker ID and token nothing is attempted, and the check says why', async () => {
	const docker = fake_docker();
	const adapter = docker_cloud_adapter(docker.request);

	for (const key of [null, 'dckr_pat_secret', 'someone:']) {
		await expect(
			adapter.info({ base_url: host.base_url, key }),
		).rejects.toThrow(/Docker ID and an access token/);
	}

	expect(docker.calls).toEqual([]);
});

test('the host check passes with a working token, has no size to report, and says when Docker refuses the token', async () => {
	const docker = fake_docker();
	const adapter = docker_cloud_adapter(docker.request);

	expect(await adapter.info(host)).toEqual({
		cpus: null,
		memory_mb: null,
	});
	await expect(
		docker_cloud_adapter(docker.request).info({
			base_url: host.base_url,
			key: 'someone:wrong',
		}),
	).rejects.toThrow('Docker refused the Docker ID and access token.');
});

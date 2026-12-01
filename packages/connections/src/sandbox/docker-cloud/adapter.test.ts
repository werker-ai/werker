import { docker_cloud_size, type JsonValue } from '@werkerai/domain';
import { spawnSync } from 'node:child_process';
import * as v from 'valibot';
import { afterEach, expect, test, vi } from 'vitest';
import { check_file_script } from '../files.ts';
import type {
	SandboxChange,
	SandboxGrant,
	SandboxSettings,
} from '../types.ts';
import {
	docker_cloud_adapter,
	type DockerCloudRequest,
} from './adapter.ts';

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
			storedSecrets: v.optional(
				v.object({ secrets: v.array(v.string()) }),
			),
		}),
	),
});

/** A GitHub secret as the adapter writes it. */
const secret_schema = v.object({
	displayName: v.optional(v.string()),
	serviceType: v.literal('github'),
	token: v.object({ value: v.string() }),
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

	/** GitHub secrets by name: the token each holds, and its version. */
	const secrets = new Map<
		string,
		{ display_name: string; token: string; etag: string }
	>();

	/** Docker's secrets API, as the adapter uses it. */
	const secret = (
		path: string,
		method: string,
		url: URL,
		body: string,
		headers: Record<string, string>,
	) => {
		if (path === '/v1/secrets' && method === 'GET') {
			const filter = url.searchParams.get('filter');

			return json(200, {
				secrets: [...secrets].flatMap(([name, one]) =>
					filter === `display_name=${one.display_name}`
						? [{ name, etag: one.etag }]
						: [],
				),
			});
		}

		if (path === '/v1/secrets' && method === 'POST') {
			const made = v.parse(secret_schema, JSON.parse(body));
			const name = `secrets/sec_${next++}`;

			secrets.set(name, {
				display_name: made.displayName ?? '',
				token: made.token.value,
				etag: '"1"',
			});

			return json(201, { name, etag: '"1"' });
		}

		const one = secrets.get(path.slice('/v1/'.length));

		if (!one) return json(404, { message: 'Secret not found' });

		if (method === 'GET')
			return json(200, { name: path.slice(4), etag: one.etag });

		if (method === 'PUT') {
			if (headers['if-match'] !== one.etag)
				return json(412, { message: 'etag mismatch' });

			one.token = v.parse(
				secret_schema,
				JSON.parse(body),
			).token.value;
			one.etag = `"${Number(one.etag.slice(1, -1)) + 1}"`;

			return json(200, { name: path.slice(4), etag: one.etag });
		}

		secrets.delete(path.slice('/v1/'.length));

		return json(200, {});
	};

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

		if (path.startsWith('/v1/secrets'))
			return secret(path, method, url, body, headers);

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
		secrets,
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
		workspace_id: 'workspace',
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
			'werker.workspace': 'workspace',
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
			workspace_id: 'workspace',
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
				workspace_id: 'workspace',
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

type Init = Parameters<DockerCloudRequest>[1];

type Sent = { method: string; url: string } & Pick<
	Init,
	'headers' | 'body'
>;

/** `docker`, answering with `instead` wherever that gives a reply. */
const replaced =
	(
		docker: ReturnType<typeof fake_docker>,
		instead: (
			url: URL,
			init: Init,
		) => Response | undefined | Promise<Response | undefined>,
	): DockerCloudRequest =>
	async (address, init) =>
		(await instead(new URL(address), init)) ??
		docker.request(address, init);

const base64 = (text: string) => Buffer.from(text).toString('base64');
const api_address = host.base_url;
const sandbox_address = 'https://sbx_1.sbx.test';

const is_output = (url: URL) => url.pathname.endsWith('/output');

const is_sandbox_read = (url: URL, init: Init) =>
	init.method === 'GET' && url.pathname.endsWith('/sandboxes/sbx_1');

const credentials_asked = (docker: ReturnType<typeof fake_docker>) =>
	docker.calls.filter((call) =>
		call.url.endsWith('/endpoint-credentials'),
	).length;

afterEach(() => {
	vi.useRealTimers();
});

test('every request of a run keeps its order, address, headers and body', async () => {
	const docker = fake_docker([]);
	const sent: Sent[] = [];
	const changes: string[] = [];

	const request = replaced(docker, (url, init) => {
		sent.push({ url: url.href, ...init });

		return undefined;
	});

	const sandbox = open(
		{ ...docker, request },
		'run-1',
		{ network: 'gateway', allowed_hosts: ['registry.npmjs.org'] },
		(change) => changes.push(change),
	);

	docker.files.set('/work/a', Buffer.from('a'));
	await sandbox.shell('true');
	await sandbox.read_file('/work/a', 10);
	await sandbox.stop();
	await sandbox.shell('true');
	await sandbox.destroy();

	const api = { authorization: 'Bearer api-token' };
	const api_json = { ...api, 'content-type': 'application/json' };
	const own = { authorization: 'Bearer endpoint-token' };
	const own_json = { ...own, 'content-type': 'application/json' };
	const one = `${api_address}/v1/sandboxes/sbx_1`;

	const found = {
		method: 'GET',
		url: `${api_address}/v1/sandboxes?pageSize=100&filter=display_name%3Dwerker-run-run-1`,
		headers: api,
	};

	const policy = {
		method: 'GET',
		url: `${api_address}/v1/network-policies`,
		headers: api,
	};

	const read = { method: 'GET', url: one, headers: api };

	const credential = {
		method: 'POST',
		url: `${one}/endpoint-credentials`,
		headers: api_json,
		body: '{"permissions":["sandboxesExec","sandboxesFilesRead"],"ttl":"300s"}',
	};

	const work = {
		method: 'POST',
		url: `${sandbox_address}/v1/processes/exec`,
		headers: own_json,
		body: '{"cmd":["mkdir","-p","/work"]}',
	};

	const started = {
		method: 'POST',
		url: `${sandbox_address}/v1/processes`,
		headers: own_json,
		body: expect.stringMatching(
			/^\{"cmd":\["sh","-c",".*","sh","true","3145728"\],"env":\{"WERKER_RUN_ID":"run-1"\},"workingDir":"\/work"\}$/,
		),
	};

	const output = (process: string) => ({
		method: 'GET',
		url: `${sandbox_address}/v1/processes/${process}/output?resumeFrom=0`,
		headers: own,
	});

	expect(sent).toEqual([
		{
			method: 'POST',
			url: 'https://hub.docker.com/v2/auth/token',
			headers: { 'content-type': 'application/json' },
			body: '{"identifier":"someone","secret":"dckr_pat_secret"}',
		},
		policy,
		found,
		{
			method: 'POST',
			url: `${api_address}/v1/sandboxes`,
			headers: api_json,
			body: JSON.stringify({
				displayName: 'werker-run-run-1',
				imageRef: 'node:22-alpine',
				resources: { cpus: 1, memoryMib: 2048 },
				labels: {
					'werker.scope': 'werker',
					'werker.run': 'run-1',
					'werker.workspace': 'workspace',
				},
				networkPolicies: [
					{ mode: 'denyAll', allowNetworks: ['registry.npmjs.org'] },
				],
				features: {
					timeouts: { timeout: '86400s', onTimeout: 'stop' },
				},
			}),
		},
		credential,
		work,
		started,
		output('proc-2'),
		{
			method: 'POST',
			url: `${sandbox_address}/v1/processes/exec`,
			headers: own_json,
			body: JSON.stringify({
				cmd: ['sh', '-c', check_file_script, 'sh', '/work/a', '10'],
			}),
		},
		{
			method: 'GET',
			url: `${sandbox_address}/v1/files/content?path=%2Fwork%2Fa`,
			headers: own,
		},
		read,
		{
			method: 'POST',
			url: `${one}/stop`,
			headers: { ...api_json, 'if-match': '"v1"' },
			body: '{}',
		},
		policy,
		found,
		read,
		{
			method: 'POST',
			url: `${one}/start`,
			headers: { ...api_json, 'if-match': '"v2"' },
			body: '{}',
		},
		credential,
		work,
		started,
		output('proc-3'),
		found,
		read,
		{
			method: 'DELETE',
			url: `${one}?force=true`,
			headers: { ...api, 'if-match': '"v3"' },
		},
	]);
	expect(changes).toEqual([
		'created',
		'stopped',
		'started',
		'deleted',
	]);
});

test('an API token Docker refuses is replaced once and the call sent again', async () => {
	const docker = fake_docker();
	let refusals = 1;

	const request = replaced(docker, (url) =>
		url.host === 'connect.docker.test' && refusals-- > 0
			? json(401, { message: 'Unauthorized' })
			: undefined,
	);

	const adapter = docker_cloud_adapter(request);

	expect(await adapter.info(host)).toEqual({
		cpus: null,
		memory_mb: null,
	});
	expect(docker.sign_ins()).toBe(2);

	refusals = Infinity;
	await expect(adapter.info(host)).rejects.toThrow(
		'Docker check failed: Unauthorized',
	);
	// The token it had, then one new one: no third try.
	expect(docker.sign_ins()).toBe(3);
});

test('an API token is kept until a minute before it expires, and only for its own key', async () => {
	vi.useFakeTimers();

	const began = Date.now();
	const docker = fake_docker();
	const adapter = docker_cloud_adapter(docker.request);

	// Not a token that says when it expires: five minutes.
	await adapter.info(host);
	vi.setSystemTime(began + 239_999);
	await adapter.info(host);
	expect(docker.sign_ins()).toBe(1);
	vi.setSystemTime(began + 240_000);
	await adapter.info(host);
	expect(docker.sign_ins()).toBe(2);

	await adapter.info({ ...host, key: 'other:dckr_pat_secret' });
	expect(docker.sign_ins()).toBe(3);
	await adapter.info(host);
	expect(docker.sign_ins()).toBe(4);
});

test('an API token that says when it expires is kept until a minute before then', async () => {
	vi.useFakeTimers();

	const began = Date.now();
	const docker = fake_docker();

	const token = [
		'header',
		Buffer.from(
			JSON.stringify({ exp: Math.floor(began / 1000) + 3600 }),
		).toString('base64url'),
		'signature',
	].join('.');

	let sign_ins = 0;

	const request = replaced(docker, (url, init) => {
		if (url.host === 'hub.docker.com') {
			sign_ins++;

			return json(200, { access_token: token });
		}

		return init.headers.authorization === `Bearer ${token}`
			? docker.request(url.href, {
					...init,
					headers: { authorization: 'Bearer api-token' },
				})
			: undefined;
	});

	const adapter = docker_cloud_adapter(request);
	const expires = (Math.floor(began / 1000) + 3600) * 1000;

	await adapter.info(host);
	vi.setSystemTime(expires - 60_001);
	await adapter.info(host);
	expect(sign_ins).toBe(1);
	vi.setSystemTime(expires - 60_000);
	await adapter.info(host);
	expect(sign_ins).toBe(2);
});

test('a sign-in Docker fails for another reason says what Docker said', async () => {
	const docker = fake_docker();

	const request = replaced(docker, (url) =>
		url.host === 'hub.docker.com'
			? new Response('down', { status: 500 })
			: undefined,
	);

	await expect(
		docker_cloud_adapter(request).info(host),
	).rejects.toThrow('Docker sign-in failed: HTTP 500');
});

test('a sandbox’s own token is kept until a minute before it expires, and asked for again after a stop', async () => {
	vi.useFakeTimers();

	const began = Date.now();
	const docker = fake_docker();
	const sandbox = open(docker, 'run-1');

	await sandbox.shell('true');
	vi.setSystemTime(began + 239_999);
	await sandbox.shell('true');
	expect(credentials_asked(docker)).toBe(1);
	vi.setSystemTime(began + 240_000);
	await sandbox.shell('true');
	expect(credentials_asked(docker)).toBe(2);

	await sandbox.stop();
	await sandbox.shell('true');
	expect(credentials_asked(docker)).toBe(3);
});

test('a sandbox’s own token with no expiry is kept four minutes', async () => {
	vi.useFakeTimers();

	const began = Date.now();
	const docker = fake_docker();
	let asked = 0;

	const request = replaced(docker, (url) => {
		if (!url.pathname.endsWith('/endpoint-credentials'))
			return undefined;
		asked++;

		return json(200, { token: 'endpoint-token' });
	});

	const sandbox = open({ ...docker, request }, 'run-1');

	await sandbox.shell('true');
	vi.setSystemTime(began + 239_999);
	await sandbox.shell('true');
	expect(asked).toBe(1);
	vi.setSystemTime(began + 240_000);
	await sandbox.shell('true');
	expect(asked).toBe(2);
});

test('a sandbox that refuses its token is given a new one once and the call sent again', async () => {
	const docker = fake_docker();
	let refusals = 1;

	const request = replaced(docker, (url) =>
		url.host.endsWith('.sbx.test') && refusals-- > 0
			? json(401, { message: 'Unauthorized' })
			: undefined,
	);

	const sandbox = open({ ...docker, request }, 'run-1');

	expect((await sandbox.shell('echo hi')).stdout).toBe('hi\n');
	expect(credentials_asked(docker)).toBe(2);
	expect(docker.commands).toHaveLength(2);

	refusals = Infinity;
	await expect(sandbox.shell('echo hi')).rejects.toThrow(
		'command failed: Unauthorized',
	);
	expect(credentials_asked(docker)).toBe(3);
});

test('a running command is read at once, then half as often each time, at most every two seconds', async () => {
	vi.useFakeTimers();

	const docker = fake_docker();
	const at: number[] = [];
	const began = Date.now();

	const request = replaced(docker, (url) => {
		if (is_output(url)) at.push(Date.now() - began);

		return undefined;
	});

	docker.state.hold = true;

	const result = open({ ...docker, request }, 'run-1').shell(
		'echo hi',
	);

	await vi.advanceTimersByTimeAsync(7100);
	expect(at).toEqual([0, 100, 300, 700, 1500, 3100, 5100, 7100]);

	docker.state.hold = false;
	await vi.advanceTimersByTimeAsync(2000);
	expect(await result).toEqual({
		stdout: 'hi\n',
		stderr: '',
		exit_code: 0,
	});
	expect(at).toHaveLength(9);
});

test('a command’s output is joined across reads, each from where the last one ended', async () => {
	vi.useFakeTimers();

	const docker = fake_docker();
	const from: (string | null)[] = [];

	const pages: JsonValue[] = [
		{
			chunks: [
				{ stream: 'stdout', data: base64('a') },
				{ stream: 'stderr', data: base64('x') },
			],
			nextResumeFrom: 5,
		},
		{ chunks: [{ data: base64('b') }] },
		{
			chunks: [{ stream: 'stderr', data: base64('y') }],
			nextResumeFrom: '9',
			exited: { exitCode: 7 },
		},
	];

	const request = replaced(docker, (url) => {
		if (!is_output(url)) return undefined;
		from.push(url.searchParams.get('resumeFrom'));

		return json(200, pages[from.length - 1] ?? {});
	});

	const result = open({ ...docker, request }, 'run-1').shell('true');

	await vi.advanceTimersByTimeAsync(300);
	expect(await result).toEqual({
		stdout: 'ab',
		stderr: 'xy',
		exit_code: 7,
	});
	expect(from).toEqual(['0', '5', '5']);
});

/**
 * A Docker whose reads of a command's output go as `script` says, a
 * letter a read: `f` fails to get through, `p` has nothing new, and
 * any other is the fake's own reply.
 */
const scripted_output = (
	docker: ReturnType<typeof fake_docker>,
	script: string,
) => {
	let read = 0;

	return replaced(docker, (url) => {
		if (!is_output(url)) return undefined;

		const step = script[read++];

		if (step === 'f') throw new Error('socket closed');

		return step === 'p' ? json(200, { chunks: [] }) : undefined;
	});
};

test('five reads of a running command may fail in a row; a sixth fails the command', async () => {
	vi.useFakeTimers();

	const docker = fake_docker();

	const survived = open(
		{ ...docker, request: scripted_output(docker, 'fffffpfffff') },
		'run-1',
	).shell('echo hi');

	await vi.advanceTimersByTimeAsync(30_000);
	expect((await survived).stdout).toBe('hi\n');

	const failed = expect(
		open(
			{ ...docker, request: scripted_output(docker, 'ffffff') },
			'run-2',
		).shell('echo hi'),
	).rejects.toThrow('socket closed');

	await vi.advanceTimersByTimeAsync(30_000);
	await failed;
});

test('a command Docker cannot start, or whose output it refuses, fails with what Docker said', async () => {
	const docker = fake_docker();

	const no_output = replaced(docker, (url) =>
		is_output(url) ? json(500, { message: 'gone' }) : undefined,
	);

	await expect(
		open({ ...docker, request: no_output }, 'run-1').shell('true'),
	).rejects.toThrow('command output failed: gone');

	const no_start = replaced(docker, (url) =>
		url.pathname === '/v1/processes'
			? json(500, { message: 'no room' })
			: undefined,
	);

	await expect(
		open({ ...docker, request: no_start }, 'run-1').shell('true'),
	).rejects.toThrow('command failed: no room');
});

/** A Docker whose new sandboxes are not running yet. */
const slow_to_create = (
	docker: ReturnType<typeof fake_docker>,
	reads: number[],
) => {
	const began = Date.now();

	return replaced(docker, async (url, init) => {
		if (is_sandbox_read(url, init)) reads.push(Date.now() - began);

		if (
			init.method !== 'POST' ||
			!url.pathname.endsWith('/sandboxes')
		)
			return undefined;
		await docker.request(url.href, init);

		const [made] = [...docker.stored.values()];

		if (!made) return undefined;
		made.core.status = 'creating';

		return json(201, view(made));
	});
};

const set_status = (
	docker: ReturnType<typeof fake_docker>,
	status: string,
) => {
	for (const one of docker.stored.values()) one.core.status = status;
};

test('a new sandbox is read every second until it runs, and only then reported created', async () => {
	vi.useFakeTimers();

	const docker = fake_docker();
	const reads: number[] = [];
	const changes: string[] = [];

	const result = open(
		{ ...docker, request: slow_to_create(docker, reads) },
		'run-1',
		{},
		(change) => changes.push(change),
	).shell('echo hi');

	await vi.advanceTimersByTimeAsync(3000);
	expect(reads).toEqual([1000, 2000, 3000]);
	expect(changes).toEqual([]);

	set_status(docker, 'running');
	await vi.advanceTimersByTimeAsync(1000);
	expect((await result).stdout).toBe('hi\n');
	expect(changes).toEqual(['created']);
	expect(reads).toHaveLength(4);
});

test('a sandbox that fails or goes while awaited fails the command, and the next command tries again', async () => {
	vi.useFakeTimers();

	const docker = fake_docker();
	const changes: string[] = [];

	const sandbox = open(
		{ ...docker, request: slow_to_create(docker, []) },
		'run-1',
		{},
		(change) => changes.push(change),
	);

	const failed = expect(sandbox.shell('true')).rejects.toThrow(
		'sandbox failed: sandboxes/sbx_1',
	);

	await vi.advanceTimersByTimeAsync(0);
	set_status(docker, 'failed');
	await vi.advanceTimersByTimeAsync(1000);
	await failed;

	set_status(docker, 'stopping');

	const gone = expect(sandbox.shell('true')).rejects.toThrow(
		'sandbox gone: sandboxes/sbx_1',
	);

	await vi.advanceTimersByTimeAsync(0);
	docker.stored.clear();
	await vi.advanceTimersByTimeAsync(1000);
	await gone;

	const again = sandbox.shell('echo hi');

	await vi.advanceTimersByTimeAsync(0);
	set_status(docker, 'running');
	await vi.advanceTimersByTimeAsync(1000);
	expect((await again).stdout).toBe('hi\n');
	expect(docker.creates()).toBe(2);
	expect(changes).toEqual(['created']);
});

test('a new sandbox is awaited ten minutes, one found on its way three', async () => {
	vi.useFakeTimers();

	const docker = fake_docker();
	const reads: number[] = [];

	const sandbox = open(
		{ ...docker, request: slow_to_create(docker, reads) },
		'run-1',
	);

	const created = expect(sandbox.shell('true')).rejects.toThrow(
		'sandbox still creating after 600 s: sandboxes/sbx_1',
	);

	await vi.advanceTimersByTimeAsync(601_000);
	await created;
	expect(reads).toHaveLength(601);

	const found = expect(sandbox.shell('true')).rejects.toThrow(
		'sandbox still creating after 180 s: sandboxes/sbx_1',
	);

	await vi.advanceTimersByTimeAsync(181_000);
	await found;
	expect(reads).toHaveLength(782);
});

test('a start whose reply is not the sandbox is awaited as starting, and a refused start or stop says why', async () => {
	vi.useFakeTimers();

	const docker = fake_docker();
	const changes: string[] = [];
	let refuse = false;

	const request = replaced(docker, async (url, init) => {
		const action = /\/(start|stop)$/.exec(url.pathname)?.[1];

		if (!action) return undefined;

		if (refuse) return json(500, { message: `no ${action}` });

		if (action === 'stop') return undefined;
		await docker.request(url.href, init);

		return json(200, {});
	});

	const sandbox = open(
		{ ...docker, request },
		'run-1',
		{},
		(change) => changes.push(change),
	);

	await sandbox.shell('true');
	await sandbox.stop();

	const started = sandbox.shell('echo hi');

	await vi.advanceTimersByTimeAsync(1000);
	expect((await started).stdout).toBe('hi\n');
	expect(changes).toEqual(['created', 'stopped', 'started']);

	refuse = true;
	await expect(sandbox.stop()).rejects.toThrow(
		'sandbox stop failed: no stop',
	);

	set_status(docker, 'stopped');
	await expect(sandbox.shell('true')).rejects.toThrow(
		'sandbox start failed: no start',
	);
	expect(changes).toEqual(['created', 'stopped', 'started']);
});

test('a sandbox Docker already stopped is not stopped again', async () => {
	const docker = fake_docker();
	const changes: string[] = [];

	const sandbox = open(docker, 'run-1', {}, (change) =>
		changes.push(change),
	);

	await sandbox.shell('true');
	set_status(docker, 'stopped');
	await sandbox.stop();

	expect(
		docker.calls.some((call) => call.url.endsWith('/stop')),
	).toBe(false);
	expect(changes).toEqual(['created']);
});

/** A Docker that refuses the first `refusals` deletes. */
const slow_to_delete = (
	docker: ReturnType<typeof fake_docker>,
	refusals: number,
	tries: number[],
) => {
	const began = Date.now();

	return replaced(docker, (_url, init) => {
		if (init.method !== 'DELETE') return undefined;
		tries.push(Date.now() - began);

		return tries.length > refusals
			? undefined
			: json(500, { message: 'busy' });
	});
};

test('a delete Docker refuses is tried three times, a second and then two apart', async () => {
	vi.useFakeTimers();

	const docker = fake_docker();
	const changes: string[] = [];
	const tries: number[] = [];

	const sandbox = open(
		{ ...docker, request: slow_to_delete(docker, 2, tries) },
		'run-1',
		{},
		(change) => changes.push(change),
	);

	await sandbox.shell('true');

	const destroyed = sandbox.destroy();

	await vi.advanceTimersByTimeAsync(3000);
	await destroyed;
	expect(tries).toEqual([0, 1000, 3000]);
	expect(changes).toEqual(['created', 'deleted']);
	expect(docker.stored.size).toBe(0);
});

test('a delete refused three times fails with what Docker said, and reports nothing deleted', async () => {
	vi.useFakeTimers();

	const docker = fake_docker();
	const changes: string[] = [];
	const tries: number[] = [];
	const request = slow_to_delete(docker, Infinity, tries);

	const sandbox = open(
		{ ...docker, request },
		'run-1',
		{},
		(change) => changes.push(change),
	);

	await sandbox.shell('true');

	let settled = false;

	const removed = expect(
		docker_cloud_adapter(request)
			.remove(host, 'run-1')
			.finally(() => {
				settled = true;
			}),
	).rejects.toThrow(
		'sandbox delete failed after 3 tries: sandbox delete failed: busy',
	);

	await vi.advanceTimersByTimeAsync(5999);
	expect(settled).toBe(false);
	await vi.advanceTimersByTimeAsync(1);
	await removed;
	expect(tries).toHaveLength(3);

	const destroyed = expect(sandbox.destroy()).rejects.toThrow(
		'sandbox delete failed after 3 tries',
	);

	await vi.advanceTimersByTimeAsync(6000);
	await destroyed;
	expect(tries).toHaveLength(6);
	expect(changes).toEqual(['created']);
});

test('a sandbox gone by the time it is deleted is not reported deleted', async () => {
	const docker = fake_docker();
	const changes: string[] = [];

	const request = replaced(docker, (_url, init) =>
		init.method === 'DELETE'
			? json(404, { message: 'Sandbox not found' })
			: undefined,
	);

	const sandbox = open(
		{ ...docker, request },
		'run-1',
		{},
		(change) => changes.push(change),
	);

	await sandbox.shell('true');
	await sandbox.destroy();
	expect(changes).toEqual(['created']);
});

test('a file that grew past the limit, or that Docker will not send, is refused', async () => {
	const docker = fake_docker();

	docker.files.set('/work/a', Buffer.alloc(10));

	await expect(
		open(docker, 'run-1').read_file('/work/a', 5),
	).rejects.toThrow(
		'/work/a is 10 bytes; files can be at most 5 bytes.',
	);

	const request = replaced(docker, (url) =>
		url.pathname === '/v1/files/content'
			? json(500, { message: 'disk' })
			: undefined,
	);

	await expect(
		open({ ...docker, request }, 'run-1').read_file('/work/a', 50),
	).rejects.toThrow('reading /work/a failed: disk');
});

test('a sandbox whose /work cannot be made, or that takes no commands, fails its first command', async () => {
	const docker = fake_docker();

	let reply = json(200, {
		exitCode: 1,
		stderr: base64('read-only\n'),
	});

	const request = replaced(docker, (url) =>
		url.pathname === '/v1/processes/exec' ? reply : undefined,
	);

	await expect(
		open({ ...docker, request }, 'run-1').shell('true'),
	).rejects.toThrow('sandbox create failed: /work: read-only');

	reply = new Response('oops', { status: 500 });
	await expect(
		open({ ...docker, request }, 'run-1').shell('true'),
	).rejects.toThrow('command failed: HTTP 500');
});

test('a sandbox with no address of its own takes no commands', async () => {
	const docker = fake_docker();

	const request = replaced(docker, (url) =>
		url.searchParams.has('filter')
			? json(200, {
					sandboxes: [
						{
							name: 'sandboxes/bare',
							displayName: 'werker-run-run-1',
							core: { status: 'running' },
						},
					],
				})
			: undefined,
	);

	await expect(
		open({ ...docker, request }, 'run-1').shell('true'),
	).rejects.toThrow('sandbox has no endpoint: sandboxes/bare');
	expect(docker.creates()).toBe(0);
});

test('a name Docker says is taken, with no sandbox of that name, fails the create', async () => {
	const docker = fake_docker();

	const request = replaced(docker, (url, init) =>
		init.method === 'POST' && url.pathname.endsWith('/sandboxes')
			? json(409, { message: 'taken' })
			: undefined,
	);

	await expect(
		open({ ...docker, request }, 'run-1').shell('true'),
	).rejects.toThrow('sandbox create failed: taken');
});

test('commands sent together share one sandbox', async () => {
	const docker = fake_docker();
	const sandbox = open(docker, 'run-1');

	const results = await Promise.all([
		sandbox.shell('echo a'),
		sandbox.shell('echo b'),
	]);

	expect(results.map((result) => result.stdout)).toEqual([
		'a\n',
		'b\n',
	]);
	expect(docker.creates()).toBe(1);
	expect(
		docker.commands.filter((cmd) => cmd[0] === 'mkdir'),
	).toHaveLength(1);
});

test('without an API address nothing is sent, and each call rejects rather than throws', async () => {
	const docker = fake_docker();
	const adapter = docker_cloud_adapter(docker.request);
	const nowhere = { base_url: null, key: null };
	const message = 'Docker cloud sandboxes have no API address.';

	const sandbox = adapter.open({
		host: nowhere,
		run_id: 'run-1',
		workspace_id: 'workspace',
		settings,
		grant: null,
	});

	await expect(sandbox.shell('true')).rejects.toThrow(message);
	await expect(sandbox.destroy()).rejects.toThrow(message);
	await expect(adapter.info(nowhere)).rejects.toThrow(message);
	await expect(adapter.list(nowhere)).rejects.toThrow(message);
	await expect(adapter.remove(nowhere, 'run-1')).rejects.toThrow(
		message,
	);
	expect(docker.calls).toEqual([]);
});

test('the sweep reads every page of sandboxes, and the check reads one sandbox', async () => {
	const docker = fake_docker();
	const queries: string[] = [];

	const labels = {
		'werker.scope': 'werker',
		'werker.run': 'run-9',
		'werker.workspace': 'workspace',
	};

	const request = replaced(docker, (url) => {
		if (!url.pathname.endsWith('/v1/sandboxes')) return undefined;
		queries.push(url.search);

		if (url.searchParams.get('pageSize') === '1') return undefined;

		return url.searchParams.has('pageToken')
			? json(200, {
					sandboxes: [{ name: 'sandboxes/b', core: { labels } }],
				})
			: json(200, {
					sandboxes: [
						{
							name: 'sandboxes/a',
							displayName: 'first',
							core: { labels: { ...labels, 'werker.run': 'run-8' } },
						},
						{
							name: 'sandboxes/c',
							core: {
								labels: { ...labels, 'werker.scope': 'other' },
							},
						},
					],
					nextPageToken: 'p2',
				});
	});

	const adapter = docker_cloud_adapter(request);

	expect(await adapter.list(host)).toEqual({
		sandboxes: [
			{ run_id: 'run-8', workspace_id: 'workspace', name: 'first' },
			{
				run_id: 'run-9',
				workspace_id: 'workspace',
				name: 'sandboxes/b',
			},
		],
		grants: [],
	});

	// An address saved with a closing slash is the same address.
	await adapter.info({ ...host, base_url: `${host.base_url}/` });
	expect(queries).toEqual([
		'?pageSize=100',
		'?pageSize=100&pageToken=p2',
		'?pageSize=1',
	]);
	expect(docker.calls.at(-1)?.url).toBe(
		`${api_address}/v1/sandboxes?pageSize=1`,
	);
});

test('a list or policy Docker will not give fails with what Docker said', async () => {
	const docker = fake_docker([]);

	const request = replaced(docker, (url) =>
		url.host === 'connect.docker.test'
			? new Response('', { status: 503 })
			: undefined,
	);

	await expect(
		docker_cloud_adapter(request).list(host),
	).rejects.toThrow('sandbox list failed: HTTP 503');
	await expect(
		open({ ...docker, request }, 'run-1', {
			network: 'gateway',
			allowed_hosts: ['example.com'],
		}).shell('true'),
	).rejects.toThrow('network policy read failed: HTTP 503');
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
	docker: ReturnType<typeof fake_docker>,
	run_id: string,
	grant: SandboxGrant | null,
) =>
	docker_cloud_adapter(docker.request).open({
		host,
		run_id,
		workspace_id: 'workspace',
		settings: { ...settings, network: 'open' },
		grant,
	});

const tokens = (docker: ReturnType<typeof fake_docker>) =>
	[...docker.secrets.values()].map((one) => ({
		label: one.display_name,
		token: one.token,
	}));

test('a run given a GitHub token gets a github secret, made before its sandbox and attached to it', async () => {
	const docker = fake_docker();

	await open_with(docker, 'run-1', git_grant('ghs_first')).shell(
		'true',
	);

	expect(tokens(docker)).toEqual([
		{ label: 'werker-run-run-1-github', token: 'ghs_first' },
	]);
	expect(docker.created()[0]?.features?.storedSecrets).toEqual({
		secrets: [...docker.secrets.keys()],
	});

	const posts = docker.calls
		.filter((call) => call.method === 'POST')
		.map((call) => new URL(call.url).pathname);

	expect(posts.indexOf('/sandboxes/v1/secrets')).toBeLessThan(
		posts.indexOf('/sandboxes/v1/sandboxes'),
	);
});

test('a refreshed grant replaces the token once, and a grant with none leaves a token GitHub refuses', async () => {
	const docker = fake_docker();
	const sandbox = open_with(docker, 'run-1', git_grant('ghs_first'));

	await sandbox.shell('true');
	await sandbox.refresh_grant(git_grant('ghs_second'));

	const puts = () =>
		docker.calls.filter((call) => call.method === 'PUT').length;

	expect(tokens(docker)[0]?.token).toBe('ghs_second');
	expect(puts()).toBe(1);

	// The same token again is not written again.
	await sandbox.refresh_grant(git_grant('ghs_second'));
	expect(puts()).toBe(1);

	await sandbox.refresh_grant(git_grant());
	expect(tokens(docker)[0]?.token).toBe(`ghs_${'0'.repeat(36)}`);
});

test('deleting the sandbox, or the sweep removing its run, deletes its github secret', async () => {
	const docker = fake_docker();
	const adapter = docker_cloud_adapter(docker.request);

	const first = open_with(docker, 'run-1', git_grant('ghs_first'));

	await first.shell('true');
	await first.destroy();
	expect(tokens(docker)).toEqual([]);

	await open_with(docker, 'run-2', git_grant('ghs_second')).shell(
		'true',
	);
	await adapter.remove(host, 'run-2');
	expect(tokens(docker)).toEqual([]);
});

test('a run with no Git token, or with two, gets no secret and makes no secret calls', async () => {
	const docker = fake_docker();
	const features: unknown[] = [];

	for (const [run_id, grant] of [
		['run-1', null],
		['run-2', git_grant('ghs_a', 'ghs_b')],
	] as const) {
		const sandbox = open_with(docker, run_id, grant);

		await sandbox.shell('true');
		features.push(docker.created()[0]?.features);
		await sandbox.destroy();
	}

	expect(
		docker.calls.filter((call) => call.url.includes('/v1/secrets')),
	).toEqual([]);
	expect(features).toEqual([
		{ timeouts: { timeout: '86400s', onTimeout: 'stop' } },
		{ timeouts: { timeout: '86400s', onTimeout: 'stop' } },
	]);
});

test('a restarted worker finds the run’s github secret and writes the current token into it', async () => {
	const docker = fake_docker();

	await open_with(docker, 'run-1', git_grant('ghs_first')).shell(
		'true',
	);

	// The same run's sandbox, opened again by another worker.
	await open_with(docker, 'run-1', git_grant('ghs_later')).shell(
		'true',
	);

	expect(tokens(docker)).toEqual([
		{ label: 'werker-run-run-1-github', token: 'ghs_later' },
	]);
});

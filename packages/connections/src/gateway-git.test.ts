import {
	execFile,
	spawn,
	type ChildProcess,
} from 'node:child_process';
import {
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from 'node:fs';
import { createServer, type Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import * as v from 'valibot';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { gateway_script } from './gateway-script.ts';

const exec = promisify(execFile);
const run_id = '11111111-2222-3333-4444-555555555555';
const connection_id = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
const key = 'github-fixture-secret';

const headers = {
	'x-werker-run-id': run_id,
	'x-werker-run-token': 'run-grant',
};

let directory: string;
let gateway: ChildProcess;
let upstream: Server;
let address: string;
let redirect = false;
let redirect_hits = 0;
const authorization: string[] = [];

const git = (cwd: string, ...args: string[]) =>
	exec('git', args, {
		cwd,
		env: {
			PATH: process.env.PATH,
			HOME: directory,
			GIT_CONFIG_NOSYSTEM: '1',
			GIT_TERMINAL_PROMPT: '0',
		},
	});

const authenticated = (cwd: string, ...args: string[]) =>
	git(
		cwd,
		'-c',
		`http.${address}/.extraHeader=x-werker-run-id: ${run_id}`,
		'-c',
		`http.${address}/.extraHeader=x-werker-run-token: run-grant`,
		'-c',
		'http.followRedirects=false',
		...args,
	);

beforeAll(async () => {
	directory = mkdtempSync(join(tmpdir(), 'werker-git-'));
	mkdirSync(join(directory, 'owner'));
	mkdirSync(join(directory, 'source'));
	await git(
		directory,
		'init',
		'--bare',
		'--initial-branch=main',
		'owner/selected.git',
	);
	await git(
		directory,
		'--git-dir=owner/selected.git',
		'config',
		'http.receivepack',
		'true',
	);
	await git(
		join(directory, 'source'),
		'init',
		'--initial-branch=main',
	);
	writeFileSync(join(directory, 'source', 'hello.txt'), 'first\n');
	await git(join(directory, 'source'), 'add', '.');
	await git(
		join(directory, 'source'),
		'-c',
		'user.name=Fixture',
		'-c',
		'user.email=fixture@example.test',
		'commit',
		'-m',
		'initial',
	);
	await git(
		join(directory, 'source'),
		'push',
		join(directory, 'owner/selected.git'),
		'main',
	);
	upstream = createServer((req, res) => {
		if (req.url === '/redirect-target') {
			redirect_hits++;
			res.end('unexpected');

			return;
		}

		if (redirect) {
			res.writeHead(307, { location: '/redirect-target' });
			res.end(key);

			return;
		}

		authorization.push(String(req.headers.authorization));
		const url = new URL(req.url!, 'http://localhost');

		const backend = spawn('git', ['http-backend'], {
			env: {
				PATH: process.env.PATH,
				GIT_PROJECT_ROOT: directory,
				GIT_HTTP_EXPORT_ALL: '1',
				PATH_INFO: url.pathname,
				QUERY_STRING: url.search.slice(1),
				REQUEST_METHOD: req.method!,
				CONTENT_TYPE: String(req.headers['content-type'] ?? ''),
				CONTENT_LENGTH: String(req.headers['content-length'] ?? ''),
			},
		});

		const chunks: Buffer[] = [];
		backend.stdout.on('data', (chunk: Buffer) => chunks.push(chunk));
		backend.on('close', () => {
			const output = Buffer.concat(chunks);
			const boundary = output.indexOf('\r\n\r\n');

			const lines = output
				.subarray(0, boundary)
				.toString()
				.split('\r\n');

			for (const line of lines) {
				const colon = line.indexOf(':');

				if (colon < 0) continue;
				const name = line.slice(0, colon);
				const value = line.slice(colon + 1).trim();

				if (name.toLowerCase() === 'status')
					res.statusCode = Number(value.split(' ')[0]);
				else res.setHeader(name, value);
			}

			res.end(output.subarray(boundary + 4));
		});
		req.pipe(backend.stdin);
	});
	await new Promise<void>((resolve) =>
		upstream.listen(0, '127.0.0.1', resolve),
	);

	const bound = v.parse(
		v.object({ port: v.number() }),
		upstream.address(),
	);

	writeFileSync(
		join(directory, `${run_id}.json`),
		JSON.stringify({
			token: 'run-grant',
			connections: {
				[connection_id]: {
					origin: 'https://api.github.com',
					key,
					git: {
						origin: `http://127.0.0.1:${bound.port}`,
						repositories: ['owner/selected'],
						expires_at: Date.now() + 30_000,
					},
				},
			},
		}),
	);
	gateway = spawn(process.execPath, ['-e', gateway_script], {
		env: { WERKER_GATEWAY_PORT: '0', WERKER_GRANTS_DIR: directory },
	});
	address = await new Promise<string>((resolve) =>
		gateway.stdout!.once('data', (data: Buffer) =>
			resolve(
				`http://127.0.0.1:${/gateway on (\d+)/.exec(data.toString())![1]}`,
			),
		),
	);
});

afterAll(async () => {
	gateway?.kill();
	await new Promise<void>((resolve) =>
		upstream?.close(() => resolve()),
	);
	rmSync(directory, { recursive: true, force: true });
});

test('sandbox Git can clone, fetch and push using only its run credential', async () => {
	const clone = join(directory, 'clone');
	await authenticated(
		directory,
		'clone',
		`${address}/v1/git/${connection_id}/owner/selected.git`,
		'clone',
	);
	await authenticated(clone, 'fetch', 'origin');
	writeFileSync(join(clone, 'new.txt'), 'pushed through gateway\n');
	await git(clone, 'add', '.');
	await git(
		clone,
		'-c',
		'user.name=Fixture',
		'-c',
		'user.email=fixture@example.test',
		'commit',
		'-m',
		'gateway push',
	);
	await authenticated(clone, 'push', 'origin', 'HEAD');
	expect(
		(
			await git(
				directory,
				'--git-dir=owner/selected.git',
				'show',
				'main:new.txt',
			)
		).stdout,
	).toBe('pushed through gateway\n');
	expect(authorization.length).toBeGreaterThan(3);
	expect(new Set(authorization)).toEqual(
		new Set([
			`Basic ${Buffer.from(`x-access-token:${key}`).toString('base64')}`,
		]),
	);
	expect(
		(await git(clone, 'config', '--get', 'remote.origin.url')).stdout,
	).not.toContain(key);
});

test('gateway enforces selected repositories and refuses API and path bypasses', async () => {
	for (const path of [
		`/v1/git/${connection_id}/owner/other.git/info/refs?service=git-upload-pack`,
		`/v1/git/${connection_id}/owner/%73elected.git/info/refs?service=git-upload-pack`,
		`/v1/git/${connection_id}/owner/selected.git/info/refs?service=other`,
		`/v1/connections/${connection_id}/repos/owner/other`,
	])
		expect((await fetch(address + path, { headers })).status).toBe(
			403,
		);
	expect(
		(
			await fetch(
				`${address}/v1/git/${connection_id}/owner/selected.git/info/refs?service=git-upload-pack`,
			)
		).status,
	).toBe(403);
});

test('Git grants expire and refreshed repository permissions replace the old selection', async () => {
	const file = join(directory, `${run_id}.json`);
	const original = readFileSync(file, 'utf8');

	const bound = v.parse(
		v.object({ port: v.number() }),
		upstream.address(),
	);

	const git = {
		origin: `http://127.0.0.1:${bound.port}`,
		repositories: ['owner/selected'],
		expires_at: Date.now() - 1,
	};

	const grant = {
		token: 'run-grant',
		connections: {
			[connection_id]: { origin: 'https://api.github.com', key, git },
		},
	};

	const url = `${address}/v1/git/${connection_id}/owner/selected.git/info/refs?service=git-upload-pack`;

	try {
		writeFileSync(file, JSON.stringify(grant));
		expect((await fetch(url, { headers })).status).toBe(403);
		git.expires_at = Date.now() + 30_000;
		writeFileSync(file, JSON.stringify(grant));
		const renewed = await fetch(url, { headers });
		expect(renewed.status).toBe(200);
		await renewed.body?.cancel();
		git.repositories = ['owner/other'];
		writeFileSync(file, JSON.stringify(grant));
		expect((await fetch(url, { headers })).status).toBe(403);
	} finally {
		writeFileSync(file, original);
	}
});

test('gateway neither follows Git redirects nor returns upstream error credentials', async () => {
	redirect = true;

	try {
		const response = await fetch(
			`${address}/v1/git/${connection_id}/owner/selected.git/info/refs?service=git-upload-pack`,
			{ headers },
		);

		expect(response.status).toBe(502);
		expect(await response.text()).not.toContain(key);
		expect(redirect_hits).toBe(0);
	} finally {
		redirect = false;
	}
});

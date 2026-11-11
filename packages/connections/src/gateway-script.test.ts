import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { gateway_script } from './gateway-script.ts';

const port = 18_000 + Math.floor(Math.random() * 1000);
const run_id = '11111111-2222-3333-4444-555555555555';
const connection_id = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
let gateway: ChildProcess;
let grants: string;

beforeAll(async () => {
	grants = mkdtempSync(join(tmpdir(), 'werker-grants-'));
	writeFileSync(
		join(grants, `${run_id}.json`),
		JSON.stringify({
			token: 'right',
			connections: {
				[connection_id]: { origin: 'http://127.0.0.1:1', key: 'k' },
			},
		}),
	);
	gateway = spawn(process.execPath, ['-e', gateway_script], {
		env: {
			WERKER_GATEWAY_PORT: String(port),
			WERKER_GRANTS_DIR: grants,
			WERKER_ALLOWED_HOSTS: 'registry.npmjs.org',
		},
	});
	await new Promise<void>((ready) =>
		gateway.stdout!.once('data', () => ready()),
	);
});

afterAll(() => {
	gateway.kill();
	rmSync(grants, { recursive: true, force: true });
});

/** Sends a request to the gateway; resolves to its status code. */
function status_of(options: {
	method?: string;
	path: string;
	headers?: Record<string, string>;
}) {
	return new Promise<number>((resolve, reject) => {
		const sent = request(
			{ host: '127.0.0.1', port, ...options },
			(response) => {
				response.resume();
				resolve(response.statusCode ?? 0);
			},
		);

		sent.on('connect', (response) =>
			resolve(response.statusCode ?? 0),
		);
		sent.on('error', reject);
		sent.end();
	});
}

const key_path = `/v1/connections/${connection_id}/v1/models`;

test('refuses hosts that are not on the allowlist', async () => {
	expect(await status_of({ path: 'http://example.com/' })).toBe(403);
	expect(
		await status_of({ method: 'CONNECT', path: 'example.com:443' }),
	).toBe(403);
});

test('refuses key requests without the run token', async () => {
	expect(await status_of({ path: key_path })).toBe(403);
	expect(
		await status_of({
			path: key_path,
			headers: {
				'x-werker-run-id': run_id,
				'x-werker-run-token': 'wrong',
			},
		}),
	).toBe(403);
});

test('forwards a key request with the right token', async () => {
	// The granted connection points at a closed port, so reaching the
	// upstream fails with 502 rather than being refused with 403.
	const headers = {
		'x-werker-run-id': run_id,
		'x-werker-run-token': 'right',
	};

	expect(await status_of({ path: key_path, headers })).toBe(502);
	expect(
		await status_of({
			path: `http://werker-gateway:8080${key_path}`,
			headers,
		}),
	).toBe(502);
});

test('refuses a connection the run was not granted', async () => {
	expect(
		await status_of({
			path: '/v1/connections/ffffffff-ffff-ffff-ffff-ffffffffffff/x',
			headers: {
				'x-werker-run-id': run_id,
				'x-werker-run-token': 'right',
			},
		}),
	).toBe(403);
});

import type { JsonValue } from '@werkerai/domain';
import { createVerify, generateKeyPairSync } from 'node:crypto';
import { afterEach, expect, test, vi } from 'vitest';
import {
	convert_github_app_manifest,
	github_app_jwt,
	github_app_manifest,
	github_installation_token,
	with_installation_token,
} from './github-app.ts';
import { check_connection } from './managed.ts';

const { privateKey: private_key, publicKey: public_key } =
	generateKeyPairSync('rsa', { modulusLength: 2048 });

const pem = private_key
	.export({ type: 'pkcs1', format: 'pem' })
	.toString();

const json = (status: number, body: JsonValue) =>
	new Response(JSON.stringify(body), {
		status,
		headers: { 'content-type': 'application/json' },
	});

/** Stubs `fetch` with GitHub's answers by method and path. */
function stub_github(answers: Record<string, () => Response>) {
	const calls: {
		method: string;
		path: string;
		body: string | undefined;
	}[] = [];

	// The module sends only string bodies.
	const fetch_mock = vi.fn(
		async (url: string, init: { method?: string; body?: string }) => {
			const path = new URL(url).pathname;
			const method = init.method ?? 'GET';

			calls.push({ method, path, body: init.body });

			const answer = answers[`${method} ${path}`];

			return answer ? answer() : json(404, { message: 'Not Found' });
		},
	);

	vi.stubGlobal('fetch', fetch_mock);

	return calls;
}

afterEach(() => {
	vi.unstubAllGlobals();
});

const in_an_hour = () =>
	new Date(Date.now() + 3_600_000).toISOString();

test('the manifest registers a private App with no webhook and only the permissions Werker uses', () => {
	const manifest = github_app_manifest({
		name: 'Werker (a workspace with a long name that GitHub will cut)',
		description: 'What it is for',
		url: 'http://localhost:5173',
		redirect_url: 'http://localhost:5173/admin/github-app/created',
		setup_url: 'http://localhost:5173/admin/github-app/installed',
	});

	expect(manifest.public).toBe(false);
	expect(manifest.name).toHaveLength(34);
	// GitHub refuses a webhook URL it cannot reach, even an inactive one.
	expect(manifest).not.toHaveProperty('hook_attributes');
	expect(manifest.default_permissions).toEqual({
		metadata: 'read',
		contents: 'write',
		pull_requests: 'write',
		checks: 'read',
		statuses: 'read',
	});
});

test('the App’s JWT is signed with its key and lasts under GitHub’s ten minutes', () => {
	const now = Date.parse('2026-11-28T12:00:00Z');
	const jwt = github_app_jwt(42, pem, now);
	const [header, claims, signature] = jwt.split('.');

	expect(
		createVerify('RSA-SHA256')
			.update(`${header}.${claims}`)
			.verify(public_key, signature!, 'base64url'),
	).toBe(true);

	expect(
		JSON.parse(Buffer.from(claims!, 'base64url').toString()),
	).toEqual({
		iat: now / 1000 - 60,
		exp: now / 1000 + 540,
		iss: 42,
	});
});

test('a code from GitHub is exchanged for the App, and its other secrets are dropped', async () => {
	stub_github({
		'POST /app-manifests/abc123/conversions': () =>
			json(201, {
				id: 7,
				slug: 'werker-test',
				name: 'Werker (test)',
				pem,
				client_secret: 'not kept',
				webhook_secret: 'not kept',
			}),
	});

	expect(await convert_github_app_manifest('abc123')).toEqual({
		app: { id: 7, slug: 'werker-test' },
		name: 'Werker (test)',
		pem,
	});
});

test('a code that is not GitHub’s shape is refused before any request', async () => {
	const calls = stub_github({});

	await expect(
		convert_github_app_manifest('../app/installations'),
	).rejects.toThrow('GitHub returned an invalid code.');
	expect(calls).toEqual([]);
});

test('an installation token is minted for the App’s one installation and reused until near its end', async () => {
	const calls = stub_github({
		'GET /app/installations': () =>
			json(200, [
				{ id: 11, suspended_at: '2026-01-01T00:00:00Z' },
				{ id: 12, suspended_at: null },
			]),
		'POST /app/installations/12/access_tokens': () =>
			json(201, { token: 'ghs_minted', expires_at: in_an_hour() }),
	});

	const app = { id: 101, slug: 'werker-reuse' };

	expect(await github_installation_token(app, pem)).toBe(
		'ghs_minted',
	);
	expect(await github_installation_token(app, pem)).toBe(
		'ghs_minted',
	);
	expect(calls.map((call) => `${call.method} ${call.path}`)).toEqual([
		'GET /app/installations',
		'POST /app/installations/12/access_tokens',
	]);
});

test('a token is minted again once less than five minutes are left', async () => {
	let minted = 0;

	stub_github({
		'GET /app/installations': () => json(200, [{ id: 12 }]),
		'POST /app/installations/12/access_tokens': () =>
			json(201, {
				token: `ghs_${++minted}`,
				expires_at: new Date(Date.now() + 4 * 60_000).toISOString(),
			}),
	});

	const app = { id: 102, slug: 'werker-renew' };

	expect(await github_installation_token(app, pem)).toBe('ghs_1');
	expect(await github_installation_token(app, pem)).toBe('ghs_2');
});

test('a connection’s repositories limit the token, by name within the account', async () => {
	const calls = stub_github({
		'GET /app/installations': () => json(200, [{ id: 12 }]),
		'POST /app/installations/12/access_tokens': () =>
			json(201, { token: 'ghs_limited', expires_at: in_an_hour() }),
	});

	await github_installation_token(
		{ id: 103, slug: 'werker-limited' },
		pem,
		['owner/cv0', 'owner/api', 'owner/cv0'],
	);

	expect(calls.at(-1)?.body).toBe(
		JSON.stringify({ repositories: ['api', 'cv0'] }),
	);
});

test('an App with no live installation, or more than one, gets no token', async () => {
	stub_github({
		'GET /app/installations': () =>
			json(200, [{ id: 1, suspended_at: '2026-01-01T00:00:00Z' }]),
	});

	await expect(
		github_installation_token({ id: 104, slug: 'werker-none' }, pem),
	).rejects.toThrow(
		'The GitHub App is not installed, or is suspended.',
	);

	stub_github({
		'GET /app/installations': () => json(200, [{ id: 1 }, { id: 2 }]),
	});

	await expect(
		github_installation_token({ id: 105, slug: 'werker-two' }, pem),
	).rejects.toThrow('installed on more than one account');
});

test('a connection that is not a GitHub App keeps its key', async () => {
	const calls = stub_github({});

	const token = {
		adapter: 'github',
		config: {},
		key: 'ghp_personal',
	};

	expect(await with_installation_token(token)).toBe(token);
	expect(calls).toEqual([]);
});

test('checking an App connection reads the repositories it was given with an installation token', async () => {
	const calls = stub_github({
		'GET /app/installations': () => json(200, [{ id: 12 }]),
		'POST /app/installations/12/access_tokens': () =>
			json(201, { token: 'ghs_checked', expires_at: in_an_hour() }),
		'GET /installation/repositories': () =>
			json(200, { total_count: 4, repositories: [] }),
	});

	expect(
		await check_connection({
			adapter: 'github',
			config: { app: { id: 106, slug: 'werker-check' } },
			key: pem,
		}),
	).toEqual({
		ok: true,
		message: 'Connected. The GitHub App can use 4 repositories.',
	});
	expect(calls.at(-1)?.path).toBe('/installation/repositories');
});

test('checking an App that is not installed says to install it', async () => {
	stub_github({ 'GET /app/installations': () => json(200, []) });

	expect(
		await check_connection({
			adapter: 'github',
			config: { app: { id: 107, slug: 'werker-uninstalled' } },
			key: pem,
		}),
	).toEqual({
		ok: false,
		message:
			'The GitHub App is not installed, or is suspended. Install it and choose its repositories on GitHub.',
	});
});

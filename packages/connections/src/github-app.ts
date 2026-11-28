import type { GitHubAppRef } from '@werkerai/domain';
import { createHash, createSign } from 'node:crypto';
import * as v from 'valibot';
import { guarded_fetch, type ServiceTransport } from './transport.ts';

// GitHub App flow, from GitHub's docs (read 2026-11-28):
// registering-a-github-app-from-a-manifest, generating-a-json-web-
// token-jwt-for-a-github-app and generating-an-installation-access-
// token-for-a-github-app.

const api = 'https://api.github.com';

/**
 * What the App may do in the repositories it is given: clone and push
 * (contents), read and open pull requests, and read checks and commit
 * statuses, such as for Renovate pull requests.
 */
export const github_app_permissions = {
	metadata: 'read',
	contents: 'write',
	pull_requests: 'write',
	checks: 'read',
	statuses: 'read',
} as const;

/** GitHub's limit on an App's name. */
const name_limit = 34;

/**
 * The manifest that registers Werker's App: private, so only the
 * account that creates it can install it, and with no webhook, because
 * Werker asks GitHub rather than being told. GitHub refuses a webhook
 * URL it cannot reach, such as localhost, even one marked inactive.
 */
export function github_app_manifest(input: {
	name: string;
	description: string;
	/** Werker's own address: the App's homepage. */
	url: string;
	/** Where GitHub returns the code for the App's private key. */
	redirect_url: string;
	/** Where GitHub returns after the App is installed or changed. */
	setup_url: string;
}) {
	return {
		name: input.name.slice(0, name_limit),
		url: input.url,
		description: input.description,
		redirect_url: input.redirect_url,
		setup_url: input.setup_url,
		setup_on_update: true,
		public: false,
		default_permissions: github_app_permissions,
	};
}

function github_headers(authorization?: string) {
	const headers = new Headers({
		accept: 'application/vnd.github+json',
		'user-agent': 'werker',
		'x-github-api-version': '2026-03-10',
	});

	if (authorization) headers.set('authorization', authorization);

	return headers;
}

/** One GitHub API call, its answer parsed; `failed` when it does not parse. */
async function github_json<T>(
	schema: v.GenericSchema<unknown, T>,
	request: {
		method: 'GET' | 'POST';
		path: string;
		authorization?: string;
		/** A JSON body, for a POST. */
		body?: string | undefined;
		failed: string;
	},
	signal: AbortSignal | undefined,
): Promise<T> {
	const headers = github_headers(request.authorization);

	const init: RequestInit = { method: request.method, headers };

	if (request.body !== undefined) {
		headers.set('content-type', 'application/json');
		init.body = request.body;
	}

	if (signal) init.signal = signal;

	const response = await guarded_fetch(`${api}${request.path}`, init);
	const parsed = v.safeParse(schema, await response.json());

	if (!parsed.success) throw new Error(request.failed);

	return parsed.output;
}

const conversion = v.object({
	id: v.pipe(v.number(), v.integer(), v.minValue(1)),
	slug: v.pipe(v.string(), v.regex(/^[a-z\d][a-z\d-]*$/)),
	name: v.string(),
	pem: v.pipe(v.string(), v.startsWith('-----BEGIN')),
});

/**
 * Finishes the manifest flow: exchanges GitHub's one-hour `code` for
 * the new App's ID, slug and private key. The response also holds a
 * client secret and a webhook secret, which Werker does not use and
 * drops here.
 */
export async function convert_github_app_manifest(
	code: string,
	signal?: AbortSignal,
): Promise<{ app: GitHubAppRef; name: string; pem: string }> {
	if (!/^[\w-]{1,128}$/.test(code))
		throw new TypeError('GitHub returned an invalid code.');

	const { id, slug, name, pem } = await github_json(
		conversion,
		{
			method: 'POST',
			path: `/app-manifests/${code}/conversions`,
			failed: 'GitHub returned an unexpected App.',
		},
		signal,
	);

	return { app: { id, slug }, name, pem };
}

/**
 * A JWT that authenticates as the App: RS256, issued 60 seconds in the
 * past for clock drift, and expiring within GitHub's 10-minute limit.
 */
export function github_app_jwt(
	app_id: number,
	pem: string,
	now = Date.now(),
): string {
	const seconds = Math.floor(now / 1000);

	const part = (json: string) =>
		Buffer.from(json).toString('base64url');

	const header = JSON.stringify({ alg: 'RS256', typ: 'JWT' });

	const claims = JSON.stringify({
		iat: seconds - 60,
		exp: seconds + 540,
		iss: app_id,
	});

	const unsigned = `${part(header)}.${part(claims)}`;

	const signature = createSign('RSA-SHA256')
		.update(unsigned)
		.sign(pem, 'base64url');

	return `${unsigned}.${signature}`;
}

const installations = v.array(
	v.object({
		id: v.pipe(v.number(), v.integer(), v.minValue(1)),
		suspended_at: v.nullish(v.string()),
	}),
);

const access_token = v.object({
	token: v.pipe(v.string(), v.minLength(1)),
	expires_at: v.pipe(
		v.string(),
		v.check((value) => !Number.isNaN(Date.parse(value))),
	),
});

/** A token is handed out only with at least this long left. */
const token_margin_ms = 5 * 60_000;

/** Installation tokens by App and key, for this process only. */
const tokens = new Map<
	string,
	{ token: string; expires_at: number }
>();

/**
 * An installation token for the App, which GitHub expires after an
 * hour; cached until five minutes before then. A private App can be
 * installed only on the account that owns it, so it has one
 * installation, which Werker finds itself rather than trusting the
 * `installation_id` GitHub's redirect carries.
 *
 * `repositories` (`owner/repo`) limits the token to those, so GitHub
 * itself refuses the rest, wherever the token is used; empty means the
 * repositories chosen on GitHub.
 */
export async function github_installation_token(
	app: GitHubAppRef,
	pem: string,
	repositories: readonly string[] = [],
	signal?: AbortSignal,
	now = Date.now,
): Promise<string> {
	// GitHub takes repository names within the installation's account.
	const names = [
		...new Set(
			repositories.map((repository) => repository.split('/')[1]!),
		),
	].sort();

	const cache_key = `${app.id}:${names.join(',')}:${createHash('sha256').update(pem).digest('hex')}`;
	const cached = tokens.get(cache_key);

	if (cached && cached.expires_at - now() > token_margin_ms)
		return cached.token;

	const jwt = `Bearer ${github_app_jwt(app.id, pem, now())}`;

	const listed = await github_json(
		installations,
		{
			method: 'GET',
			path: '/app/installations',
			authorization: jwt,
			failed: 'GitHub returned unexpected installations.',
		},
		signal,
	);

	const active = listed.filter(
		(installation) => !installation.suspended_at,
	);

	if (active.length === 0)
		throw new TypeError(
			'The GitHub App is not installed, or is suspended. Install it and choose its repositories on GitHub.',
		);

	if (active.length > 1)
		throw new TypeError(
			'The GitHub App is installed on more than one account.',
		);

	const created = await github_json(
		access_token,
		{
			method: 'POST',
			path: `/app/installations/${active[0]!.id}/access_tokens`,
			authorization: jwt,
			body: names.length
				? JSON.stringify({ repositories: names })
				: undefined,
			failed: 'GitHub returned an unexpected token.',
		},
		signal,
	);

	tokens.set(cache_key, {
		token: created.token,
		expires_at: Date.parse(created.expires_at),
	});

	return created.token;
}

/**
 * The connection with a GitHub App's private key swapped for an
 * installation token, so every GitHub call and Git grant uses a token
 * that expires within the hour. Any other connection is returned as
 * it is.
 */
export async function with_installation_token<
	T extends ServiceTransport,
>(connection: T, signal?: AbortSignal): Promise<T> {
	const app = connection.config.app;

	if (connection.adapter !== 'github' || !app) return connection;

	if (!connection.key)
		throw new TypeError('The GitHub App’s private key is missing.');

	return {
		...connection,
		key: await github_installation_token(
			app,
			connection.key,
			connection.config.repositories,
			signal,
		),
	};
}

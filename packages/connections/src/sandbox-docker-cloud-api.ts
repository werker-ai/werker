import type { JsonValue } from '@werkerai/domain';
import {
	claims_schema,
	DockerCloudError,
	failure,
	headers_for,
	parsed,
	read,
	renew_before_ms,
	token_schema,
	type DockerCloudRequest,
	type Reply,
	type RequestInit,
} from './sandbox-docker-cloud-wire.ts';
import type { SandboxHost } from './sandbox-types.ts';

/** Where a Docker access token is exchanged for an API token. */
const token_url = 'https://hub.docker.com/v2/auth/token';

/** One call to Docker's API for a host: a path under its address. */
export type Request = (
	method: string,
	path: string,
	options?: { body?: JsonValue; if_match?: string | null },
) => Promise<Reply>;

/** When a token stops working: its own expiry, or five minutes. */
function token_expiry(token: string) {
	const claims = parsed(
		claims_schema,
		Buffer.from(token.split('.')[1] ?? '', 'base64url').toString(),
	);

	return claims ? claims.exp * 1000 : Date.now() + 5 * 60_000;
}

/**
 * The saved key is `<Docker ID>:<access token>`: the exchange needs
 * both. A Docker ID has no colon.
 */
function credentials(host: SandboxHost) {
	const at = host.key?.indexOf(':') ?? -1;

	if (!host.key || at < 1 || at === host.key.length - 1)
		throw new Error(
			'Docker cloud sandboxes need a Docker ID and an access token: add them in Admin → Sandboxes.',
		);

	return {
		key: host.key,
		identifier: host.key.slice(0, at),
		secret: host.key.slice(at + 1),
	};
}

/**
 * Docker's API as one adapter calls it. The API token of the last
 * sign-in is kept here and used until it is about to expire, by every
 * call with the same key.
 */
export function docker_cloud_api(request: DockerCloudRequest) {
	let session:
		| { key: string; token: string; expires_at: number }
		| undefined;

	const api_token = async (host: SandboxHost, fresh = false) => {
		const { key, identifier, secret } = credentials(host);

		if (
			!fresh &&
			session?.key === key &&
			session.expires_at - renew_before_ms > Date.now()
		)
			return session.token;

		const reply = await read(
			await request(token_url, {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ identifier, secret }),
			}),
		);

		const token = parsed(token_schema, reply.text)?.access_token;

		if (reply.status !== 200 || !token) {
			throw new DockerCloudError(
				reply.status,
				reply.status === 401
					? 'Docker refused the Docker ID and access token.'
					: failure('Docker sign-in', reply).message,
			);
		}

		session = { key, token, expires_at: token_expiry(token) };

		return token;
	};

	/** Calls Docker's API for a host, signing in again once on a 401. */
	return (host: SandboxHost): Request => {
		if (!host.base_url)
			throw new Error('Docker cloud sandboxes have no API address.');

		const base = host.base_url.replace(/\/$/, '');

		return async (method, path, options = {}) => {
			const send = async (token: string) => {
				const headers = headers_for(
					token,
					options.body !== undefined,
				);

				const init: RequestInit = { method, headers };

				if (options.if_match) headers['if-match'] = options.if_match;

				if (options.body !== undefined)
					init.body = JSON.stringify(options.body);

				return read(await request(`${base}${path}`, init));
			};

			const reply = await send(await api_token(host));

			return reply.status === 401
				? send(await api_token(host, true))
				: reply;
		};
	};
}

export type DockerCloudApi = ReturnType<typeof docker_cloud_api>;

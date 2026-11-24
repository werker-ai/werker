import { getRequestEvent } from '$app/server';
import type { CookieToSet } from '@werkerai/core';

/**
 * The request's headers with the new session's cookies in place of
 * the old ones, so the session can be read in the request that made it.
 */
export function with_session(
	headers: Headers,
	session_cookies: readonly CookieToSet[],
) {
	const signed_in = new Headers(headers);
	signed_in.set(
		'cookie',
		session_cookies
			.map(
				(cookie) =>
					`${cookie.name}=${encodeURIComponent(cookie.value)}`,
			)
			.join('; '),
	);

	return signed_in;
}

/** Sets a new session's cookies on the current request's response. */
export function set_cookies(cookies_to_set: readonly CookieToSet[]) {
	const { cookies } = getRequestEvent();

	for (const cookie of cookies_to_set) {
		cookies.set(cookie.name, cookie.value, cookie.options);
	}
}

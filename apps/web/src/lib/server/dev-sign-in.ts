import { auth, db } from '#lib/server/db.js';
import type { RequestEvent } from '@sveltejs/kit';
import {
	current_user,
	dev_user,
	ensure_dev_user,
	sign_in_email,
} from '@werkerai/core';

/**
 * Dev only: signs the request in as the dev user, creating it first
 * if a database reset removed it. Sets the session cookies and returns
 * the signed-in user, so this request is signed in too.
 */
export async function dev_sign_in(event: RequestEvent) {
	await ensure_dev_user(auth());

	const session_cookies = await sign_in_email(
		auth(),
		event.request.headers,
		{ email: dev_user.email, password: dev_user.password },
	);

	if (!session_cookies) return null;

	for (const cookie of session_cookies) {
		event.cookies.set(cookie.name, cookie.value, cookie.options);
	}

	const headers = new Headers(event.request.headers);
	headers.set(
		'cookie',
		session_cookies
			.map(
				(cookie) =>
					`${cookie.name}=${encodeURIComponent(cookie.value)}`,
			)
			.join('; '),
	);

	return current_user(auth(), db, headers);
}

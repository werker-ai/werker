import { auth, db } from '#lib/server/db.js';
import { dev_sign_in } from '#lib/server/dev-sign-in.js';
import { dev } from '$app/env';
import type { Handle } from '@sveltejs/kit/hooks';
import { current_user } from '@werkerai/core';

export const handle: Handle = async ({ event, resolve }) => {
	const path = event.url.pathname;

	if (path.startsWith('/api/auth/')) {
		event.locals.user = null;

		return resolve(event);
	}

	event.locals.user = await current_user(
		auth(),
		db,
		event.request.headers,
	);

	// Dev only: sign in as the dev user, so a database reset does not
	// mean signing up again. /sign-in still shows the form, so signing
	// out works.
	if (
		dev &&
		!event.locals.user &&
		event.request.method === 'GET' &&
		path !== '/sign-in'
	) {
		event.locals.user = await dev_sign_in(event);
	}

	return resolve(event);
};

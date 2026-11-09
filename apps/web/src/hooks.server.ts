import { auth } from '#lib/server/db.js';
import { current_user } from '@werkerai/core';
import type { Handle } from '@sveltejs/kit/hooks';

export const handle: Handle = async ({ event, resolve }) => {
	event.locals.user = event.url.pathname.startsWith('/api/auth/')
		? null
		: await current_user(auth(), event.request.headers);
	return resolve(event);
};

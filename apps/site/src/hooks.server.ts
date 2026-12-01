import { moved_to } from '#lib/moved.ts';
import { redirect } from '@sveltejs/kit';
import type { Handle } from '@sveltejs/kit/hooks';

/** Sends an old address on. Every page itself is built ahead. */
export const handle: Handle = ({ event, resolve }) => {
	const now = moved_to(event.url.pathname);

	if (now) redirect(308, `${now}${event.url.search}`);

	return resolve(event);
};

import { handle_body_size } from '#lib/server/attachments.js';
import { dev_sign_in } from '#lib/server/auth/dev-sign-in.js';
import { auth, db } from '#lib/server/db.js';
import { record_visit } from '#lib/server/visits/page-views.js';
import { dev } from '$app/env';
import { WERKER_COUNTRY_HEADER } from '$app/env/private';
import { sequence, type Handle } from '@sveltejs/kit/hooks';
import { current_user } from '@werkerai/core';

const page_view_options = {
	country_header: WERKER_COUNTRY_HEADER ?? null,
};

/** Works out the signed-in user for everything after it. */
const handle_user: Handle = async ({ event, resolve }) => {
	const path = event.url.pathname;

	// The API and MCP take a key and never a session (lib/server/api/api.ts).
	if (
		path.startsWith('/api/auth/') ||
		path === '/mcp' ||
		path === '/api/v1' ||
		path.startsWith('/api/v1/')
	) {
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
		path !== '/sign-in' &&
		path !== '/invitation'
	) {
		event.locals.user = await dev_sign_in(event);
	}

	return resolve(event);
};

/**
 * Visitor analytics, after the response and not awaited: it never
 * slows down or fails a request.
 */
const handle_page_views: Handle = async ({ event, resolve }) => {
	const response = await resolve(event);

	record_visit(db, event, response, page_view_options);

	return response;
};

// In order: a body too large is refused before anything reads it;
// then the user, since a page view records whether the visitor was
// signed in.
export const handle = sequence(
	handle_body_size,
	handle_user,
	handle_page_views,
);

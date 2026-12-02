import { db } from '#lib/server/db.js';
import { visitor_hash } from '#lib/server/visits/page-views.js';
import {
	site_view_of,
	site_visit_schema,
} from '#lib/server/visits/site-visits.js';
import {
	WERKER_COUNTRY_HEADER,
	WERKER_SITE_ORIGIN,
} from '$app/env/private';
import { error } from '@sveltejs/kit';
import { page_view_salt, record_page_view } from '@werkerai/core';
import * as v from 'valibot';
import type { RequestHandler } from './$types';

/**
 * The origin allowed to report page views, or a 404: an install with
 * no public site (WERKER_SITE_ORIGIN unset) has no such endpoint, and
 * no other origin's pages may write to the analytics.
 */
function site_origin(request: Request) {
	if (
		!WERKER_SITE_ORIGIN ||
		request.headers.get('origin') !== WERKER_SITE_ORIGIN
	)
		error(404);

	return WERKER_SITE_ORIGIN;
}

/** The browser asks first, because the report is JSON from another origin. */
const allow_site: RequestHandler = ({ request }) =>
	new Response(null, {
		status: 204,
		headers: {
			'access-control-allow-origin': site_origin(request),
			'access-control-allow-methods': 'POST',
			'access-control-allow-headers': 'content-type',
			'access-control-max-age': '86400',
			vary: 'origin',
		},
	});

/**
 * Records a page view of the public site. Answers 204 whether or not
 * it was recorded, so a page learns nothing from the reply.
 */
const post_visit: RequestHandler = async (event) => {
	const origin = site_origin(event.request);

	const visit = v.safeParse(
		site_visit_schema,
		await event.request.json().catch(() => null),
	);

	if (!visit.success) error(400);

	const view = site_view_of(visit.output, event.request.headers, {
		site_origin: origin,
		country_header: WERKER_COUNTRY_HEADER ?? null,
	});

	if (view) {
		await record_page_view(db, {
			...view,
			visitor_day: visitor_hash(
				await page_view_salt(db),
				event.getClientAddress(),
				event.request.headers.get('user-agent') ?? '',
			),
		});
	}

	return new Response(null, {
		status: 204,
		headers: {
			'access-control-allow-origin': origin,
			vary: 'origin',
		},
	});
};

export { allow_site as OPTIONS, post_visit as POST };

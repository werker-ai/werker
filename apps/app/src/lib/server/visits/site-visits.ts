/**
 * Page views of the public site (apps/site). The site is on
 * another origin with no database, so each page tells the
 * app, and the view joins the app's own in Admin → Analytics. The same
 * rules apply as for the app's page views: no IP address, cookie,
 * query string, full referrer URL or raw user agent is stored. See
 * apps/site/src/content/docs/engineering/observability.md#visitor-analytics.
 */
import type { PageViewInput } from '@werkerai/domain';
import * as v from 'valibot';
import {
	classify_user_agent,
	country_code,
	opted_out,
	referrer_host,
} from './page-views.js';

/** What a page of the site sends: where it is, and where the visitor came from. */
export const site_visit_schema = v.object({
	path: v.pipe(v.string(), v.maxLength(300)),
	referrer: v.optional(v.pipe(v.string(), v.maxLength(2000)), ''),
});

export type SiteVisit = v.InferOutput<typeof site_visit_schema>;

/**
 * The path to record, or null for one the site could not have sent: a
 * pathname of plain segments, with no query, fragment or `..`.
 */
export function site_path(path: string) {
	if (!/^\/[A-Za-z0-9/_.-]*$/.test(path) || path.includes('..'))
		return null;

	return path.length > 1 ? path.replace(/\/+$/, '') || '/' : path;
}

/** The host of an origin such as `https://werker.cloud`, or null. */
export function origin_host(origin: string) {
	try {
		return new URL(origin).hostname;
	} catch {
		return null;
	}
}

/**
 * The page view a report from the site is, or null when it is not
 * recorded: a bot, a visitor who opted out, or a path the site does
 * not have. The visitor is never signed in here: the site has no
 * sign-in and its requests carry no cookie.
 */
export function site_view_of(
	visit: SiteVisit,
	headers: Headers,
	options: { site_origin: string; country_header: string | null },
): Omit<PageViewInput, 'visitor_day'> | null {
	if (opted_out(headers)) return null;

	const agent = classify_user_agent(headers.get('user-agent'));
	const path = site_path(visit.path);
	const host = origin_host(options.site_origin);

	if (!agent || !path || !host) return null;

	return {
		path,
		referrer_host: referrer_host(visit.referrer || null, host),
		signed_in: false,
		workspace_id: null,
		device: agent.device,
		browser: agent.browser,
		country: options.country_header
			? country_code(headers.get(options.country_header))
			: null,
	};
}

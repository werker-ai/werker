/**
 * Visitor analytics: which page views the server hook records, and
 * what it keeps of each. No IP address, cookie, query string, full
 * referrer URL or raw user agent is stored; see
 * apps/site/src/content/docs/engineering/observability.md#visitor-analytics.
 */
import type { RequestEvent } from '@sveltejs/kit';
import {
	choose_membership,
	page_view_salt,
	record_page_view,
	type Database,
} from '@werkerai/core';
import type { PageViewDevice, PageViewInput } from '@werkerai/domain';
import { createHash } from 'node:crypto';

/** The parts of a SvelteKit request event a page view is made from. */
export type PageRequest = {
	readonly request: Request;
	readonly route: { readonly id: string | null };
	readonly url: URL;
	readonly locals: App.Locals;
};

/** What a request and its response say, for `should_record`. */
export type RequestFacts = {
	readonly method: string;
	readonly pathname: string;
	readonly status: number;
	readonly request_headers: Headers;
	/** The response's Content-Type, if any. */
	readonly content_type: string | null;
};

// Crawlers, link previews, uptime checks, scripts and headless
// browsers. A user agent that does not start with Mozilla/ is also
// treated as one: every browser's does.
const bot_pattern =
	/bot|crawl|spider|slurp|archiver|facebookexternalhit|embedly|preview|monitor|uptime|pingdom|statuscake|checkly|headless|lighthouse|pagespeed|phantom|selenium|puppeteer|playwright|curl|wget|httpie|python|go-http|node-fetch|undici|axios|okhttp|java\/|libwww|scrapy|postman|insomnia/i;

/** Browser families, checked in order: Edge and Opera also say Chrome. */
const browsers: readonly (readonly [string, RegExp])[] = [
	['Edge', /Edg(e|A|iOS)?\//],
	['Opera', /OPR\/|Opera/],
	['Samsung Internet', /SamsungBrowser\//],
	['Firefox', /Firefox\/|FxiOS\//],
	['Chrome', /Chrome\/|CriOS\//],
	['Safari', /Version\/[\d.]+.*Safari\//],
];

/**
 * A browser's coarse device class and family from its user agent, or
 * null for a bot, a script or no user agent (not recorded).
 */
export function classify_user_agent(user_agent: string | null): {
	device: PageViewDevice;
	browser: string;
} | null {
	const agent = user_agent?.trim() ?? '';

	if (!agent.startsWith('Mozilla/') || bot_pattern.test(agent))
		return null;

	const browser =
		browsers.find(([, pattern]) => pattern.test(agent))?.[0] ??
		'Other';

	return { device: device_class(agent), browser };
}

function device_class(agent: string): PageViewDevice {
	if (
		/iPad|Tablet|PlayBook|Silk|Kindle/i.test(agent) ||
		(/Android/i.test(agent) && !/Mobile/i.test(agent))
	)
		return 'tablet';

	if (/Mobi|iPhone|iPod|Android/i.test(agent)) return 'mobile';

	if (/Windows|Macintosh|X11|Linux|CrOS/i.test(agent))
		return 'desktop';

	return 'other';
}

/** Paths that are never pages: endpoints, SvelteKit's own, files. */
function is_page_path(pathname: string) {
	if (
		pathname.startsWith('/api/') ||
		pathname === '/api' ||
		pathname.startsWith('/_app/') ||
		pathname.startsWith('/.well-known/') ||
		pathname.endsWith('/__data.json')
	)
		return false;

	// A file such as /favicon.ico or /robots.txt.
	const last = pathname.slice(pathname.lastIndexOf('/') + 1);

	return !last.includes('.');
}

/** The visitor asked not to be tracked (Do Not Track, Global Privacy Control). */
export function opted_out(headers: Headers) {
	return headers.get('dnt') === '1' || headers.get('sec-gpc') === '1';
}

/** A prefetch or prerender by the browser, not a visit. */
function is_prefetch(headers: Headers) {
	const purpose = [
		headers.get('sec-purpose'),
		headers.get('purpose'),
		headers.get('x-purpose'),
		headers.get('x-moz'),
	]
		.join(' ')
		.toLowerCase();

	return (
		purpose.includes('prefetch') || purpose.includes('prerender')
	);
}

/**
 * Whether a request is a page view to record: a GET for a page that
 * answered with HTML (2xx or 404), loaded as a document by the
 * browser, not prefetched, and from a visitor who has not opted out.
 * Bots are left out by `classify_user_agent`.
 */
export function should_record(facts: RequestFacts) {
	const headers = facts.request_headers;
	const dest = headers.get('sec-fetch-dest');
	const mode = headers.get('sec-fetch-mode');

	return (
		facts.method === 'GET' &&
		((facts.status >= 200 && facts.status < 300) ||
			facts.status === 404) &&
		(facts.content_type ?? '').startsWith('text/html') &&
		is_page_path(facts.pathname) &&
		(dest === null || dest === 'document') &&
		(mode === null || mode === 'navigate') &&
		!is_prefetch(headers) &&
		!opted_out(headers)
	);
}

/**
 * The referring site's host name (without `www.`), or null for no
 * referrer, the same site, or something that is not a web address.
 * Never the full URL: its path and query can hold private details.
 */
export function referrer_host(
	referrer: string | null,
	own_host: string,
) {
	if (!referrer) return null;

	let url: URL;

	try {
		url = new URL(referrer);
	} catch {
		return null;
	}

	if (url.protocol !== 'http:' && url.protocol !== 'https:')
		return null;
	const host = url.hostname.toLowerCase();

	if (!host || host === own_host.toLowerCase()) return null;

	return host.replace(/^www\./, '').slice(0, 253) || null;
}

/**
 * The path to record: the route with its groups removed
 * (`/(app)/runs/[id]` is `/runs/[id]`), so IDs are not stored and
 * views of one page add up; the pathname for a page not found.
 */
export function page_path(route_id: string | null, pathname: string) {
	if (route_id) return route_id.replace(/\/\([^)]*\)/g, '') || '/';

	return pathname.slice(0, 300) || '/';
}

/**
 * The visitor's hash for today: sha256 of the day's salt, the IP
 * address and the user agent. The salt changes each UTC day and the
 * old one is overwritten, so a hash cannot be linked to the next day's
 * or turned back into an IP address.
 */
export function visitor_hash(
	salt: string,
	ip: string,
	user_agent: string,
) {
	return createHash('sha256')
		.update(`${salt}\n${ip}\n${user_agent}`)
		.digest('hex');
}

/** A two-letter country code from a trusted proxy's header, or null. */
export function country_code(value: string | null) {
	const code = value?.trim().toUpperCase() ?? '';

	// XX: unknown; T1: Tor (Cloudflare's codes).
	return /^[A-Z]{2}$/.test(code) && code !== 'XX' && code !== 'T1'
		? code
		: null;
}

/** The page view a request is, or null when it is not recorded. */
export function page_view_of(
	event: PageRequest,
	response: Pick<Response, 'status' | 'headers'>,
	options: { country_header: string | null },
): Omit<PageViewInput, 'visitor_day'> | null {
	const headers = event.request.headers;

	if (
		!should_record({
			method: event.request.method,
			pathname: event.url.pathname,
			status: response.status,
			request_headers: headers,
			content_type: response.headers.get('content-type'),
		})
	)
		return null;

	const agent = classify_user_agent(headers.get('user-agent'));

	if (!agent) return null;
	const user = event.locals.user;

	return {
		path: page_path(
			response.status === 404 ? null : event.route.id,
			event.url.pathname,
		),
		referrer_host: referrer_host(
			headers.get('referer'),
			event.url.hostname,
		),
		signed_in: user !== null,
		tenant_id: user
			? (choose_membership(user.memberships, user.active_tenant_id)
					?.tenant_id ?? null)
			: null,
		device: agent.device,
		browser: agent.browser,
		country: options.country_header
			? country_code(headers.get(options.country_header))
			: null,
	};
}

/**
 * Records the page view a request was, if it was one, without holding
 * up the response: the hook does not await it, and a failure is only
 * logged.
 */
export function record_visit(
	db: Database,
	event: PageRequest & Pick<RequestEvent, 'getClientAddress'>,
	response: Pick<Response, 'status' | 'headers'>,
	options: { country_header: string | null },
) {
	const save = async () => {
		const view = page_view_of(event, response, options);

		if (!view) return;
		// Read before the first await: the connection may be gone after.
		const ip = event.getClientAddress();
		const user_agent = event.request.headers.get('user-agent') ?? '';
		const salt = await page_view_salt(db);

		await record_page_view(db, {
			...view,
			visitor_day: visitor_hash(salt, ip, user_agent),
		});
	};

	void save().catch((cause: unknown) => {
		console.error(
			`page view was not recorded: ${cause instanceof Error ? cause.message : String(cause)}`,
		);
	});
}

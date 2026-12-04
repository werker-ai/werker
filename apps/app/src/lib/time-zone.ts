/**
 * The viewer's time zone, for queries that count by day. The browser
 * keeps it in a cookie so a page rendered on the server uses it too,
 * and the server and the browser ask for the same days.
 */

import { page } from '$app/state';

export const time_zone_cookie = 'time_zone';

const browser_zone = () =>
	Intl.DateTimeFormat().resolvedOptions().timeZone;

/** The zone the cookie gave the server, else this browser's own. */
export function viewer_time_zone(): string {
	return page.data.time_zone ?? browser_zone();
}

/** Keeps this browser's zone for the next page the server renders. */
export function remember_time_zone() {
	document.cookie = `${time_zone_cookie}=${encodeURIComponent(browser_zone())}; path=/; max-age=31536000; samesite=lax`;
}

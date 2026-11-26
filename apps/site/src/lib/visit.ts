import { site } from '#lib/site.ts';

/**
 * Tells the app that a page of the site was viewed, so the site's
 * visits appear in the app's Admin → Analytics beside its own. The
 * site is static files and cannot count anything itself.
 *
 * No cookie is sent (`credentials: 'omit'`). The app decides whether
 * to record it: it drops bots and visitors who sent Do Not Track or
 * Global Privacy Control, and it only listens to the origin named in
 * its WERKER_SITE_ORIGIN. A failure is ignored: counting must never
 * break a page.
 */
export function report_visit(path: string, referrer: string) {
	void fetch(`${site.app_url}/api/visit`, {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify({ path, referrer }),
		credentials: 'omit',
		keepalive: true,
	}).catch(() => {});
}

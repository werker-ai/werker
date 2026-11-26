/**
 * Where the public site and the app live. The site is static files at
 * the apex domain; the app, with sign-in and data, is on its own
 * subdomain so its cookies are never sent here.
 */
export const site = {
	url: 'https://werker.cloud',
	app_url: 'https://app.werker.cloud',
	/** BCP 47 language of every page. */
	language: 'en-GB',
} as const;

/** The absolute URL of a path on the site, for canonical links and feeds. */
export const absolute_url = (path: string) =>
	path === '/' ? site.url : `${site.url}${path}`;

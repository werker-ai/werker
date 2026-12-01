/**
 * Where the public site and the app live. The site is at the apex
 * domain; the app, with sign-in and data, is on its own
 * subdomain so its cookies are never sent here.
 */
export const site = {
	url: 'https://werker.cloud',
	app_url: 'https://app.werker.cloud',
	/** The source, where links out of the docs lead. */
	repository: 'https://github.com/werker-ai/werker',
	/** The project the docs pages are modelled on. */
	wiki0_url: 'https://wiki0.app',
	/** Who the site's email is from, at a domain verified in Resend. */
	email_from: 'Werker <noreply@mail.werker.cloud>',
	/** BCP 47 language of every page. */
	language: 'en-GB',
} as const;

/** The absolute URL of a path on the site, for canonical links and feeds. */
export const absolute_url = (path: string) =>
	path === '/' ? site.url : `${site.url}${path}`;

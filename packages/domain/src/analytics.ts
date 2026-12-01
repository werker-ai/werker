/**
 * Visitor analytics: one row per page view of the web app, without an
 * IP address, a cookie or the raw user agent. See
 * apps/site/src/content/docs/engineering/observability.md#visitor-analytics.
 */

/** A coarse device class from the user agent. Bots are not recorded. */
export const page_view_devices = [
	'desktop',
	'mobile',
	'tablet',
	'other',
] as const;

export type PageViewDevice = (typeof page_view_devices)[number];

/** One page view as the web app records it. */
export type PageViewInput = {
	/** The route (`/runs/[id]`), or the pathname of a page not found. Never a query string. */
	readonly path: string;
	/** The referring site's host name; null for none or the same site. */
	readonly referrer_host: string | null;
	readonly signed_in: boolean;
	/** The signed-in visitor's workspace; null when signed out. */
	readonly workspace_id: string | null;
	readonly device: PageViewDevice;
	/** Browser family, such as `Chrome` or `Firefox`; `Other` when unknown. */
	readonly browser: string;
	/** Two-letter country code from a trusted proxy header, or null. */
	readonly country: string | null;
	/**
	 * sha256 of the day's random salt, the IP address and the user
	 * agent: the same visitor counts once a day and cannot be followed
	 * to the next day, when the salt is replaced.
	 */
	readonly visitor_day: string;
};

/** A count of page views and distinct visitors for one value. */
export type PageViewCount = {
	readonly name: string;
	readonly views: number;
	readonly visitors: number;
};

/** What the site's visitors did over the last 30 days. */
export type VisitorAnalytics = {
	/** Oldest first, one per day in the viewer's time zone. */
	readonly days: readonly {
		/** `YYYY-MM-DD` in the viewer's time zone. */
		readonly date: string;
		readonly views: number;
		readonly visitors: number;
	}[];
	readonly pages: readonly PageViewCount[];
	readonly referrers: readonly PageViewCount[];
	readonly devices: readonly PageViewCount[];
	readonly browsers: readonly PageViewCount[];
	readonly countries: readonly PageViewCount[];
	/** `signed in` and `anonymous`. */
	readonly signed_in: readonly PageViewCount[];
};

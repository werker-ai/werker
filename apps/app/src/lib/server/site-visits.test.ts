import { describe, expect, it } from 'vitest';
import { site_path, site_view_of } from './site-visits.js';

const chrome =
	'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const options = {
	site_origin: 'https://werker.cloud',
	country_header: 'cf-ipcountry',
};

const headers = (extra: Record<string, string> = {}) =>
	new Headers({ 'user-agent': chrome, ...extra });

describe('site_path', () => {
	it('keeps a pathname and drops a trailing slash', () => {
		expect(site_path('/')).toBe('/');
		expect(site_path('/blog/a-post/')).toBe('/blog/a-post');
		expect(site_path('/self-hosting')).toBe('/self-hosting');
	});

	it('refuses a query, a fragment, a full URL and a climb', () => {
		expect(site_path('/pricing?ref=x')).toBeNull();
		expect(site_path('/pricing#top')).toBeNull();
		expect(site_path('https://example.com/')).toBeNull();
		expect(site_path('/../etc')).toBeNull();
		expect(site_path('pricing')).toBeNull();
	});
});

describe('site_view_of', () => {
	it('is a signed-out view with the referring host only', () => {
		expect(
			site_view_of(
				{
					path: '/pricing',
					referrer: 'https://www.example.com/search?q=werker',
				},
				headers({ 'cf-ipcountry': 'nl' }),
				options,
			),
		).toEqual({
			path: '/pricing',
			referrer_host: 'example.com',
			signed_in: false,
			workspace_id: null,
			device: 'desktop',
			browser: 'Chrome',
			country: 'NL',
		});
	});

	it('has no referrer for a move within the site', () => {
		const view = site_view_of(
			{ path: '/fit', referrer: 'https://werker.cloud/' },
			headers(),
			options,
		);

		expect(view?.referrer_host).toBeNull();
	});

	it('is not recorded for a bot, an opt-out or a bad path', () => {
		const visit = { path: '/pricing', referrer: '' };

		expect(
			site_view_of(
				visit,
				new Headers({ 'user-agent': 'curl/8.0' }),
				options,
			),
		).toBeNull();
		expect(
			site_view_of(visit, headers({ 'sec-gpc': '1' }), options),
		).toBeNull();
		expect(
			site_view_of(
				{ path: '/x?token=1', referrer: '' },
				headers(),
				options,
			),
		).toBeNull();
	});
});

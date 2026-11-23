import { describe, expect, it } from 'vitest';
import {
	classify_user_agent,
	country_code,
	page_path,
	page_view_of,
	referrer_host,
	should_record,
	visitor_hash,
	type RequestFacts,
} from './page-views.js';

const agents = {
	chrome_mac:
		'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
	edge_windows:
		'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0',
	firefox_linux:
		'Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0',
	safari_iphone:
		'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
	chrome_android_phone:
		'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
	samsung_tablet:
		'Mozilla/5.0 (Linux; Android 13; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0.0.0 Safari/537.36',
	safari_ipad:
		'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
};

describe('classify_user_agent', () => {
	it.each([
		[agents.chrome_mac, 'desktop', 'Chrome'],
		[agents.edge_windows, 'desktop', 'Edge'],
		[agents.firefox_linux, 'desktop', 'Firefox'],
		[agents.safari_iphone, 'mobile', 'Safari'],
		[agents.chrome_android_phone, 'mobile', 'Chrome'],
		[agents.samsung_tablet, 'tablet', 'Samsung Internet'],
		[agents.safari_ipad, 'tablet', 'Safari'],
	])('classifies %s', (agent, device, browser) => {
		expect(classify_user_agent(agent)).toEqual({ device, browser });
	});

	it.each([
		null,
		'',
		'curl/8.5.0',
		'python-requests/2.31',
		'UptimeRobot/2.0',
		'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
		'Mozilla/5.0 (compatible; bingbot/2.0)',
		'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/131.0.0.0 Safari/537.36',
		'Mozilla/5.0 (compatible; UptimeRobot/2.0; http://www.uptimerobot.com/)',
		'facebookexternalhit/1.1',
		'Mozilla/5.0 (Macintosh) Slackbot-LinkExpanding 1.0',
	])('leaves out the bot or script %s', (agent) => {
		expect(classify_user_agent(agent)).toBeNull();
	});

	it('names an unknown browser Other', () => {
		expect(
			classify_user_agent('Mozilla/5.0 (Windows NT 10.0)'),
		).toEqual({ device: 'desktop', browser: 'Other' });
	});
});

const page_request = (
	headers: Record<string, string> = {},
	change: Partial<RequestFacts> = {},
): RequestFacts => ({
	method: 'GET',
	pathname: '/',
	status: 200,
	request_headers: new Headers({
		'sec-fetch-dest': 'document',
		'sec-fetch-mode': 'navigate',
		...headers,
	}),
	content_type: 'text/html',
	...change,
});

describe('should_record', () => {
	it('records a page loaded in the browser', () => {
		expect(should_record(page_request())).toBe(true);
	});

	it('records a page not found, and one without fetch metadata', () => {
		expect(should_record(page_request({}, { status: 404 }))).toBe(
			true,
		);
		expect(
			should_record({
				...page_request(),
				request_headers: new Headers(),
			}),
		).toBe(true);
	});

	it.each([
		['a POST', {}, { method: 'POST' }],
		['a redirect', {}, { status: 303 }],
		['a server error', {}, { status: 500 }],
		['JSON', {}, { content_type: 'application/json' }],
		['an endpoint', {}, { pathname: '/api/runs' }],
		['an auth endpoint', {}, { pathname: '/api/auth/session' }],
		['page data', {}, { pathname: '/runs/__data.json' }],
		[
			'SvelteKit files and remote functions',
			{},
			{ pathname: '/_app/remote/x' },
		],
		['a file', {}, { pathname: '/favicon.ico' }],
		['robots.txt', {}, { pathname: '/robots.txt' }],
		[
			'a fetch',
			{ 'sec-fetch-dest': 'empty', 'sec-fetch-mode': 'cors' },
			{},
		],
		['an iframe', { 'sec-fetch-dest': 'iframe' }, {}],
		['a prefetch', { 'sec-purpose': 'prefetch' }, {}],
		['a prerender', { 'sec-purpose': 'prefetch;prerender' }, {}],
		['a Firefox prefetch', { 'x-moz': 'prefetch' }, {}],
		['Do Not Track', { dnt: '1' }, {}],
		['Global Privacy Control', { 'sec-gpc': '1' }, {}],
	])('leaves out %s', (_, headers, change) => {
		expect(should_record(page_request(headers, change))).toBe(false);
	});
});

describe('referrer_host', () => {
	it('keeps only the host of another site', () => {
		expect(
			referrer_host(
				'https://www.Example.com/search?q=secret&token=abc',
				'werker.example',
			),
		).toBe('example.com');
		expect(
			referrer_host(
				'http://news.ycombinator.com/item?id=1',
				'werker.example',
			),
		).toBe('news.ycombinator.com');
	});

	it.each([
		null,
		'',
		'not a url',
		'https://werker.example/runs/1',
		'android-app://com.example/',
	])('is null for %s', (referrer) => {
		expect(referrer_host(referrer, 'werker.example')).toBeNull();
	});
});

describe('page_path', () => {
	it('records the route without its groups', () => {
		expect(page_path('/(app)/runs/[id]', '/runs/abc')).toBe(
			'/runs/[id]',
		);
		expect(page_path('/(app)', '/')).toBe('/');
		expect(page_path('/sign-in', '/sign-in')).toBe('/sign-in');
	});

	it('records the pathname of a page not found', () => {
		expect(page_path(null, '/wp-admin')).toBe('/wp-admin');
		expect(page_path(null, `/${'a'.repeat(400)}`)).toHaveLength(300);
	});
});

describe('visitor_hash', () => {
	it('is the same for one visitor on one day, and differs with the salt', () => {
		const today = visitor_hash(
			'salt-1',
			'203.0.113.5',
			agents.chrome_mac,
		);

		expect(today).toMatch(/^[0-9a-f]{64}$/);
		expect(
			visitor_hash('salt-1', '203.0.113.5', agents.chrome_mac),
		).toBe(today);
		expect(
			visitor_hash('salt-2', '203.0.113.5', agents.chrome_mac),
		).not.toBe(today);
		expect(
			visitor_hash('salt-1', '203.0.113.6', agents.chrome_mac),
		).not.toBe(today);
		expect(today).not.toContain('203.0.113.5');
	});
});

describe('country_code', () => {
	it('keeps a two-letter code and drops unknown and Tor', () => {
		expect(country_code('gb')).toBe('GB');
		expect(country_code('XX')).toBeNull();
		expect(country_code('T1')).toBeNull();
		expect(country_code('United Kingdom')).toBeNull();
		expect(country_code(null)).toBeNull();
	});
});

describe('page_view_of', () => {
	const tenant = '11111111-1111-4111-8111-111111111111';

	const event = (
		headers: Record<string, string>,
		user: App.Locals['user'] = null,
	) => ({
		request: new Request('https://werker.example/runs/abc?token=x', {
			headers: {
				'user-agent': agents.firefox_linux,
				'sec-fetch-dest': 'document',
				'sec-fetch-mode': 'navigate',
				...headers,
			},
		}),
		route: { id: '/(app)/runs/[id]' },
		url: new URL('https://werker.example/runs/abc?token=x'),
		locals: { user },
	});

	const html = new Response('', {
		status: 200,
		headers: { 'content-type': 'text/html' },
	});

	it('keeps the route, referring site, device and browser, never the query', () => {
		expect(
			page_view_of(
				event({ referer: 'https://search.example/?q=werker' }),
				html,
				{ country_header: null },
			),
		).toEqual({
			path: '/runs/[id]',
			referrer_host: 'search.example',
			signed_in: false,
			tenant_id: null,
			device: 'desktop',
			browser: 'Firefox',
			country: null,
		});
	});

	it('takes the country only from the configured header', () => {
		const headers = { 'cf-ipcountry': 'DE' };

		expect(
			page_view_of(event(headers), html, { country_header: null })
				?.country,
		).toBeNull();
		expect(
			page_view_of(event(headers), html, {
				country_header: 'cf-ipcountry',
			})?.country,
		).toBe('DE');
	});

	it('records a signed-in visitor with their active tenant', () => {
		const view = page_view_of(
			event(
				{},
				{
					id: 'u1',
					email: 'me@example.com',
					instance_admin: false,
					active_tenant_id: tenant,
					memberships: [
						{
							tenant_id: tenant,
							tenant_name: 'One',
							role: 'owner',
							overrides: [],
						},
					],
				},
			),
			html,
			{ country_header: null },
		);

		expect(view).toMatchObject({
			signed_in: true,
			tenant_id: tenant,
		});
	});

	it('is null for a bot', () => {
		expect(
			page_view_of(event({ 'user-agent': 'Googlebot/2.1' }), html, {
				country_header: null,
			}),
		).toBeNull();
	});
});

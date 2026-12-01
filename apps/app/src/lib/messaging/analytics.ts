export const analytics_copy = {
	tab: 'Analytics',
	description:
		'How people used this site over the last 30 days: every page loaded in a browser, in the app and on the public site. No IP address or cookie is kept; a visitor is counted once a day from a hash that changes daily. Bots and visitors who ask not to be tracked are left out.',
	empty:
		'No page views recorded yet. They are recorded as people load pages in a browser.',
	views: 'Page views, 30 days',
	visitors_per_day: 'Visitors a day',
	visitors_per_day_note: 'Average over 30 days',
	signed_in_share: 'Signed in',
	signed_in_note: 'Share of page views',
	referred_share: 'From other sites',
	referred_note: 'Share of page views',
	chart: 'Page views and visitors per day',
	chart_note:
		'Visitors are counted once a day. A move between pages inside the app is not a new page view.',
	chart_views: 'Page views',
	chart_visitors: 'Visitors',
	pages: 'Top pages',
	pages_label: 'Most viewed pages',
	page: 'Page',
	referrers: 'Top referrers',
	referrers_label: 'Sites visitors came from',
	referrer: 'Site',
	devices: 'Devices',
	devices_label: 'Page views by device',
	device: 'Device',
	device_names: {
		desktop: 'Desktop',
		mobile: 'Phone',
		tablet: 'Tablet',
		other: 'Other',
	},
	browsers: 'Browsers',
	browsers_label: 'Page views by browser',
	browser: 'Browser',
	countries: 'Countries',
	countries_label: 'Page views by country',
	country: 'Country',
	signed_in: 'Signed in or not',
	signed_in_label:
		'Page views by signed-in visitors and anonymous ones',
	visitor: 'Visitor',
	signed_in_names: { signed_in: 'Signed in', anonymous: 'Anonymous' },
	views_column: 'Views',
	visitors_column: 'Visitors',
	share: 'Share',
	noun: 'rows',
	none: 'None recorded in the last 30 days.',
	no_countries:
		'No country recorded. A country is kept only when a trusted proxy in front of the app sets one (WERKER_COUNTRY_HEADER).',
} as const;

export const usage_copy = {
	tab: 'Usage',
	description:
		"What runs in this workspace spent on models over the last 30 days. Cost is at the provider catalog's prices and is an estimate.",
	cost: 'Cost, 30 days',
	input: 'Input tokens',
	output: 'Output tokens',
	runs: 'Runs with usage',
	tokens_chart: 'Tokens per day',
	cost_chart: 'Cost per day',
	chart_note: 'A run counts on the day it was queued.',
	by_model: 'By model',
	model: 'Model',
	model_runs: 'Runs',
	cached: 'Cached input',
	top_runs: 'Runs that spent most',
	run: 'Run',
	queued: 'Queued',
	tokens: 'Tokens',
	empty:
		'No usage recorded yet. It is recorded as runs finish, stop or wait.',
	run_tokens: 'Tokens',
	run_tokens_value: (input: string, output: string) =>
		`${input} in, ${output} out`,
	run_cost: 'Cost',
	cost_unknown: 'Unknown',
	cost_unknown_note:
		"The provider's catalog gives this model no price.",
	run_cost_part_unknown: (cost: string) =>
		`${cost}, plus models with no catalog price`,
} as const;

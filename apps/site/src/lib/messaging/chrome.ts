/** The header, footer and the words around a content page. */
export const chrome_copy = {
	skip: 'Skip to content',
	sign_in: 'Sign in',
	nav_label: 'Main',
	menu: 'Menu',
	blog: 'Blog',
	home: 'Home',
	/** Short names for the pages, by slug, where a title is too long. */
	labels: {
		'how-it-works': 'How it works',
		connections: 'Connections',
		'self-hosting': 'Self-hosting',
		security: 'Security',
		architecture: 'Architecture',
		observability: 'Costs and traces',
		pricing: 'Pricing',
		status: 'Status',
		fit: 'Is it for you?',
		faq: 'Questions',
	},
	/** The pages the header links to; the footer lists them all. */
	header: [
		'how-it-works',
		'self-hosting',
		'security',
		'pricing',
		'status',
	],
	footer: {
		note: 'Werker is Dutch for worker.',
		licence: 'Planned as open source under the MIT licence.',
		pages_title: 'Werker',
		more_title: 'More',
		machines_title: 'For agents',
		llms: 'llms.txt',
		llms_full: 'llms-full.txt',
		sitemap: 'Sitemap',
		feed: 'Blog feed',
	},
	page: {
		updated: 'Updated',
		markdown: 'This page as markdown',
		next_title: 'Read next',
	},
	/** The words on a share card, beside the page's own title. */
	card: {
		site: 'Agents and workflows from a description',
		page: 'About Werker',
		blog: 'Blog',
		docs: 'Docs',
		domain: 'werker.cloud',
		note: 'Open source · Self-hosted first',
	},
	not_found: {
		title: 'Page not found',
		lead: 'Nothing lives at this address.',
		back: 'Back to the start',
	},
} as const;

const labels = new Map<string, string>(
	Object.entries(chrome_copy.labels),
);

/** A page's short name for a menu, or undefined when it has none. */
export const page_label = (slug: string) => labels.get(slug);

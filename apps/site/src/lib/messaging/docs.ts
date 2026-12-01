export const docs_copy = {
	title: 'Docs',
	nav_label: 'Docs',
	toggle_sidebar: 'Show or hide the sidebar',
	resize_sidebar: 'Resize sidebar',
	switch_theme: 'Switch theme',
	/** The headings docs are grouped under. */
	groups: {
		start: 'Start here',
		using: 'Using Werker',
		running: 'Running it',
		engineering: 'Working on the code',
	},
	filter: 'Filter docs',
	no_match: 'No docs match.',
	on_this_page: 'On this page',
	linked_from: 'Linked from',
	/** Read out after a link to another site. */
	new_tab: ' (opens in a new tab)',
	graph: {
		title: 'Link graph',
		description:
			'How the docs link to each other: a larger circle has more links.',
		help: 'Click a doc to open it. Drag one to move it, drag the background to pan, and scroll to zoom.',
		label: 'The docs and the links between them',
		counts: (docs: number, links: number) =>
			`${docs} docs · ${links} links`,
		links: (count: number) =>
			`linked with ${count} ${count === 1 ? 'doc' : 'docs'}`,
	},
	search: {
		open: 'Search docs',
		description: 'Search the docs and jump to the section',
		placeholder: 'Search docs…',
		loading: 'Loading…',
		failed: 'Search could not be loaded.',
		empty: 'Nothing matches that.',
		sections: 'Sections',
		documents: 'Docs',
		more: 'More',
		to_light: 'Switch to light theme',
		to_dark: 'Switch to dark theme',
	},
	/** The credit: this section is modelled on wiki0. */
	wiki0: {
		title: 'Want this for your repo?',
		body: 'These docs are modelled on wiki0, which opens any repository\u2019s markdown like this.',
		command: 'pnpx @wiki0/cli ui .',
		link: 'Get wiki0',
	},
} as const;

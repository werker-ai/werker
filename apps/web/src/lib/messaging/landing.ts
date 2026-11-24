export const product = {
	name: 'Werker',
	tagline: 'Describe the work.',
	description:
		'Werker turns your instructions into agents and workflows that run.',
	status:
		'Early and not hardened: describe some work and Werker builds and runs it.',
} as const;

/** The public page at `/`. Planned things are worded as planned. */
export const landing_copy = {
	url: 'https://werker.cloud',
	sign_in: 'Sign in',
	lead: 'Say what you want done. Werker builds the agents and the workflow for it, then runs them in a sandbox where they can run code and produce files.',
	example: {
		label: 'An example of a run',
		you: 'You describe',
		description:
			'Check a website for broken links and report each one with its page.',
		werker: 'Werker builds and runs',
		steps: [
			{ name: 'Crawl the site', agent: 'Crawler' },
			{ name: 'Check every link', agent: 'Link checker' },
			{ name: 'Write the report', agent: 'Reporter' },
		],
		result: 'broken-links.md',
		result_note: 'The file the run keeps',
		note: 'An illustration. The agents and steps Werker builds depend on what you describe.',
	},
	run: {
		title: 'How a run goes',
		steps: [
			{
				name: 'You describe the work',
				detail:
					'Plain words, in one box. There are no blocks to wire together.',
			},
			{
				name: 'Werker builds what it needs',
				detail:
					'One agent for a single job, or a workflow of several agents when the work has stages. Both are saved.',
			},
			{
				name: 'It runs in a sandbox',
				detail:
					'Each run gets its own container, where agents run commands and keep files. You watch every step live.',
			},
			{
				name: 'It asks when it needs you',
				detail:
					'A step that needs something only you can give pauses the run. Answer, and the run continues from that step.',
			},
			{
				name: 'You run it again',
				detail:
					'Edit the saved agent or workflow, run it again, or put it on a schedule.',
			},
		],
	},
	state: {
		title: 'Where it stands',
		lead: 'Werker is early. It works end to end on one machine and is not hardened for public deployment.',
		built_title: 'Works today',
		built: [
			'Agents and workflows built from a description',
			'Runs that resume after a crash without redoing finished steps',
			'A sandbox per run, with keys kept outside it',
			'Schedules: every hour, day or week',
			'Connections to model providers, GitHub, HTTP APIs and MCP servers',
			'Sign-in, tenants and roles',
		],
		missing_title: 'Not built yet',
		missing: [
			'Billing and credits',
			'The hosted cloud',
			'Hardening for a public deployment',
			'Most automated backend tests',
		],
	},
	offerings: {
		title: 'Three ways to run it',
		lead: 'Werker is planned as open source under the MIT licence, with self-hosting first.',
		list: [
			{
				name: 'Self-hosted',
				detail:
					'Free. You run it on your own server and bring your own AI provider keys. A private single-server install works today.',
				status: 'Being built first',
			},
			{
				name: 'Hosted white-label',
				detail:
					'Werker runs the instance; you bring your provider accounts, your branding and your domain. Flat fee.',
				status: 'Planned',
			},
			{
				name: 'Cloud',
				detail:
					'AI and sandboxes included, paid with prepaid credits. For people who do not want provider accounts.',
				status: 'Planned',
			},
		],
	},
	footer: 'Werker is Dutch for worker.',
} as const;

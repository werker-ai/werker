import type { ReelName } from './reels.ts';

type Shown = {
	readonly reel: ReelName;
	readonly title: string;
	readonly detail: string;
	/** Read out in place of the reel. */
	readonly label: string;
	readonly more?: { readonly label: string; readonly slug: string };
};

const shown: readonly Shown[] = [
	{
		reel: 'create-agent',
		title: 'One job? You get an agent.',
		detail:
			'Werker asks what it needs to know, shows you a brief, then builds the agent and runs it.',
		label:
			'A request becomes an agent: a question is answered, a brief approved, and the agent returns a summary table.',
	},
	{
		reel: 'create-factory',
		title: 'Ongoing work? You get a team.',
		detail:
			'A factory is a lead and specialists who keep working on one thing, such as a website.',
		label:
			'A request becomes a factory with a lead and four specialists.',
		more: { label: 'How factories work', slug: 'how-it-works' },
	},
	{
		reel: 'factory-team',
		title: 'Change who does what',
		detail:
			'Edit a member’s instructions, add a team, move people between them.',
		label:
			'A member is edited, a second team is added and a member is moved into it.',
	},
	{
		reel: 'factory-work',
		title: 'Hand it work and watch',
		detail:
			'The lead shares it out, members work at the same time, and someone asks you when only you know the answer.',
		label:
			'A request is shared out between members, one asks a question, it is answered and the work is finished.',
	},
	{
		reel: 'factory-preview',
		title: 'Run what they built',
		detail:
			'Press Run it. The project starts in its own sandbox and you get a link to use it.',
		label:
			'A finished project is started, opened and used: a booking is cancelled on the new page.',
		more: { label: 'Where agent code runs', slug: 'security' },
	},
];

/** The public page at `/`. Planned things are worded as planned. */
export const landing_copy = {
	title: 'Describe the work. AI agents do it.',
	lead: 'Type what you want done. Werker builds the agents, runs them in a sandbox and gives you the result.',
	start: { label: 'Run it on your server', slug: 'self-hosting' },
	how: { label: 'How it works', slug: 'how-it-works' },
	hero: {
		reel: 'create-workflow',
		label:
			'A request becomes a workflow of four agents, which run one after another and return a chart and a file.',
	},
	shown_title: 'What you can do',
	shown,
	state: {
		title: 'Where it stands',
		lead: 'Werker is early. It works end to end and is live on our own server. The design is still changing.',
		more: { label: 'Everything built and not built', slug: 'status' },
	},
	offerings: {
		title: 'Three ways to run it',
		lead: 'Planned as open source under the MIT licence, self-hosting first.',
		more: { label: 'The offerings in detail', slug: 'pricing' },
		list: [
			{
				name: 'Self-hosted',
				detail:
					'Free, on your server, with your own AI provider keys. A private single-server install works today.',
				status: 'Being built first',
			},
			{
				name: 'Hosted white-label',
				detail:
					'Werker runs it. Your provider accounts, branding and domain, for a flat fee.',
				status: 'Planned',
			},
			{
				name: 'Cloud',
				detail:
					'AI and sandboxes included, paid with prepaid credits.',
				status: 'Planned',
			},
		],
	},
} as const;

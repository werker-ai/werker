import type {
	Factory,
	FactoryMember,
	FactoryStatus,
	FactoryThread,
	StarterChangeState,
	WorkMetrics,
	WorkSummary,
} from '@werkerai/domain';

export const factory_id = 'bookings';
export const model_id = 'claude-opus-5-5';

const member = (
	name: string,
	role: FactoryMember['role'],
	responsibilities: string,
	instructions: string,
	allowed_tools: string[],
	model_id = 'claude-opus-5-5',
): FactoryMember => ({
	id: `m-${name.toLowerCase()}`,
	agent_id: `a-${name.toLowerCase()}`,
	name,
	instructions,
	role,
	team_id: role === 'lead' ? null : 'team-1',
	responsibilities,
	model_id,
	allowed_tools,
});

export const first_members: FactoryMember[] = [
	member(
		'Maya',
		'lead',
		'Plans the work, hands it out and reports back.',
		'You lead the Bookings site team. Break each request into small tasks and ask the right member.',
		[],
	),
	member(
		'Build',
		'member',
		'Frontend: pages, forms and styling.',
		'Build the booking pages in Svelte. Keep them fast and accessible.',
		['shell'],
		'claude-sonnet-5-5',
	),
	member(
		'Server',
		'member',
		'Backend: the booking API and database.',
		'Write the API and the database changes. Never double-book a slot.',
		['shell'],
		'claude-sonnet-5-5',
	),
	member(
		'Check',
		'member',
		'QA: tests the site before it ships.',
		'Test every change. Report what failed and how to repeat it.',
		['shell'],
		'claude-haiku-5-5',
	),
	member(
		'Write',
		'member',
		'Docs: guides and the help pages.',
		'Write short, plain help pages for guests and staff.',
		[],
		'claude-haiku-5-5',
	),
];

export const first_factory: Factory = {
	id: factory_id,
	name: 'Bookings site',
	description:
		'A site where guests book a table and staff manage the day.',
	brief: null,
	conversation_prompt: null,
	turn_limit: null,
	listen: true,
	starter: null,
	teams: [{ id: 'team-1', name: 'Team', purpose: '', position: 0 }],
	members: first_members,
};

const now = new Date(Date.now() - 90_000).toISOString();

export const change_state: StarterChangeState = {
	change: null,
	events: [],
};

export const threads: FactoryThread[] = [
	{
		id: 't-1',
		factory_id,
		subject: 'Booking form',
		status: 'open',
		team_id: null,
		created_at: now,
	},
	{
		id: 't-2',
		factory_id,
		subject: 'Opening hours page',
		status: 'open',
		team_id: null,
		created_at: now,
	},
];

export const status: FactoryStatus = {
	turns: [
		{
			run_id: 'r-1',
			agent_id: 'a-build',
			thread_id: 't-1',
			subject: 'Booking form',
			status: 'running',
			listening: false,
			queued_at: now,
			started_at: now,
			needs: null,
			resumes: 0,
			answering: {
				author_agent_id: 'a-maya',
				excerpt: 'Build the booking form',
			},
		},
		{
			run_id: 'r-2',
			agent_id: 'a-server',
			thread_id: 't-1',
			subject: 'Booking form',
			status: 'running',
			listening: false,
			queued_at: now,
			started_at: now,
			needs: null,
			resumes: 0,
			answering: {
				author_agent_id: 'a-maya',
				excerpt: 'Add the booking API',
			},
		},
	],
	asks: [],
	rooms: [
		{ thread_id: 't-1', working: true, waiting: 0, last: null },
		{ thread_id: 't-2', working: false, waiting: 0, last: null },
	],
	cost: 1.42,
	cost_complete: true,
	project: null,
};

/** Metrics tab (mounted, not shown): no work yet. */
const no_work: WorkMetrics = {
	started: 0,
	finished: 0,
	done: 0,
	scored: 0,
	passed: 0,
	cost_total: 0,
	cost_typical: null,
	cost_high: null,
	cost_mean: null,
	complete: true,
	work_ms_typical: null,
	work_ms_high: null,
	interventions: 0,
};

const no_figure = { value: null, change: null };

export const no_summary: WorkSummary = {
	range: '30d',
	current: no_work,
	previous: no_work,
	comparable: false,
	figures: {
		volume: no_figure,
		success: no_figure,
		cost: no_figure,
		time: no_figure,
		stepped_in: no_figure,
	},
};

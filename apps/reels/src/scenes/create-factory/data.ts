import type {
	CreationBrief,
	CreationQuestion,
	Factory,
	FactoryMember,
	FactoryStatus,
	RunDetail,
	RunEvent,
	RunEventData,
	RunOutcome,
	StarterChangeState,
	WorkFigure,
	WorkMetrics,
	WorkSummary,
} from '@werkerai/domain';

export const request =
	'A team that builds and maintains our bookings website';

export const run_id = 'bookings-run';
export const factory_id = 'bookings';
export const run_path = `/runs/${run_id}/events`;

export const run: RunDetail = {
	id: run_id,
	status: 'queued',
	instructions: request,
	attempts: 1,
	queued_at: '2026-11-30T09:00:00Z',
	started_at: null,
	finished_at: null,
	steps_total: 0,
	steps_done: 0,
	is_workflow: true,
	is_generating: true,
	agent_id: null,
	agent_name: null,
	workflow_id: null,
	workflow_name: null,
	model_id: 'claude-opus-5-5',
	result: null,
	error: null,
	needs: null,
	archived_at: null,
	questions: null,
	resumes: 0,
	shape: true,
};

let next_id = 1;

export const run_event = (data: RunEventData): RunEvent => ({
	id: next_id++,
	at: '2026-11-30T09:00:02Z',
	kind: 'creation',
	text: '',
	data,
});

export const status = (patch: Partial<RunOutcome>): RunOutcome => ({
	status: 'running',
	result: null,
	error: null,
	needs: null,
	started_at: '2026-11-30T09:00:01Z',
	finished_at: null,
	...patch,
});

export const question: CreationQuestion = {
	label: 'Hosting',
	question: 'Where should the bookings site run?',
	example: null,
	recommended: 'On your own server',
	options: ['A cloud host'],
};

export const brief: CreationBrief = {
	kind: 'factory',
	name: 'Bookings site',
	summary:
		'A team that builds and maintains the bookings website, led by Maya.',
	parts: [
		'Maya leads the team and plans the work',
		'Build writes the frontend',
		'Server writes the backend',
		'Check tests every change',
		'Write keeps the docs current',
	],
	done: [
		'Guests can book and cancel online',
		'Every change is tested before it ships',
	],
	assumed: ['The site is hosted in the cloud'],
};

const member = (
	name: string,
	role: FactoryMember['role'],
	responsibilities: string,
): FactoryMember => ({
	id: `m-${name.toLowerCase()}`,
	agent_id: `a-${name.toLowerCase()}`,
	name,
	instructions: responsibilities,
	role,
	team_id: role === 'lead' ? null : 't-site',
	responsibilities,
	model_id: 'claude-opus-5-5',
	allowed_tools: [],
});

export const team: FactoryMember[] = [
	member('Maya', 'lead', 'Plans the work and leads the team'),
	member('Build', 'member', 'Frontend'),
	member('Server', 'member', 'Backend'),
	member('Check', 'member', 'QA'),
	member('Write', 'member', 'Docs'),
];

export const factory_with = (count: number): Factory => ({
	id: factory_id,
	name: 'Bookings site',
	description:
		'Builds and maintains the bookings website: pages, booking flow, tests and docs.',
	brief: { done: brief.done, assumed: brief.assumed },
	conversation_prompt: null,
	turn_limit: null,
	listen: true,
	starter: null,
	teams: [
		{ id: 't-site', name: 'Website', purpose: '', position: 0 },
	],
	members: team.slice(0, count),
});

export const no_change: StarterChangeState = {
	change: null,
	events: [],
};

export const idle: FactoryStatus = {
	turns: [],
	asks: [],
	rooms: [],
	cost: 0,
	cost_complete: true,
	project: null,
};

const no_metrics: WorkMetrics = {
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

const no_figure: WorkFigure = { value: null, change: null };

export const no_work: WorkSummary = {
	range: '30d',
	current: no_metrics,
	previous: no_metrics,
	comparable: false,
	figures: {
		volume: no_figure,
		success: no_figure,
		cost: no_figure,
		time: no_figure,
		stepped_in: no_figure,
	},
};

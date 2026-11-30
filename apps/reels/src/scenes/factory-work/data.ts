import type {
	Factory,
	FactoryActiveTurn,
	FactoryMember,
	FactoryMessage,
	FactoryStatus,
	FactoryThread,
	FactoryTurn,
	Project,
	ProjectFile,
	ProjectSave,
	WorkMetrics,
	WorkSummary,
} from '@werkerai/domain';

export const factory_id = 'bookings';
export const thread_id = 'cancel-page';
export const project_id = 'bookings-site';
export const subject = 'Add a cancellation page and test it';

const member = (
	id: string,
	name: string,
	role: FactoryMember['role'],
	responsibilities: string,
): FactoryMember => ({
	id: `m-${id}`,
	agent_id: id,
	name,
	instructions: responsibilities,
	role,
	team_id: role === 'lead' ? null : 'team-1',
	responsibilities,
	model_id: 'claude-opus-5-5',
	allowed_tools: ['shell'],
});

export const factory: Factory = {
	id: factory_id,
	name: 'Bookings site',
	description:
		'Builds and looks after the booking site for a small hotel.',
	brief: {
		done: [
			'Guests can book and cancel a stay online',
			'Every change is tested before it is saved',
		],
		assumed: ['Guests are known by a booking code'],
	},
	conversation_prompt: null,
	turn_limit: null,
	listen: false,
	starter: null,
	teams: [{ id: 'team-1', name: 'Team', purpose: '', position: 0 }],
	members: [
		member('maya', 'Maya', 'lead', 'Plans the work and hands it out'),
		member('build', 'Build', 'member', 'Frontend pages and styling'),
		member('server', 'Server', 'member', 'Backend, API and data'),
		member('check', 'Check', 'member', 'QA: tests and checks'),
		member('write', 'Write', 'member', 'Docs and guest emails'),
	],
};

const at = (seconds_ago: number) =>
	new Date(Date.now() - seconds_ago * 1000).toISOString();

export const thread: FactoryThread = {
	id: thread_id,
	factory_id,
	subject,
	status: 'open',
	team_id: null,
	created_at: at(0),
};

export const message = (
	id: string,
	author_agent_id: string | null,
	recipients: string[],
	content: string,
	run_id: string | null,
): FactoryMessage => ({
	id,
	thread_id,
	author: author_agent_id ? 'agent' : 'user',
	author_agent_id,
	recipients,
	content,
	run_id,
	artifacts: [],
	opened_room: null,
	created_at: at(0),
});

export const turn = (
	run_id: string,
	agent_id: string,
	message_id: string,
	status: FactoryTurn['status'],
	extra: Partial<FactoryTurn> = {},
): FactoryTurn => ({
	run_id,
	agent_id,
	message_id,
	parent_run_id: null,
	continues_run_id: null,
	listening: false,
	status,
	started_at: status === 'running' ? at(0) : null,
	needs: null,
	resumes: 0,
	...extra,
});

export const active = (
	t: FactoryTurn,
	excerpt: string,
	from: string | null,
): FactoryActiveTurn => ({
	run_id: t.run_id,
	agent_id: t.agent_id,
	thread_id,
	subject,
	status: t.status === 'needs_input' ? 'needs_input' : 'running',
	listening: false,
	queued_at: at(5),
	started_at: t.started_at,
	needs: t.needs,
	resumes: t.resumes,
	answering: { author_agent_id: from, excerpt },
});

export const project: Project = {
	id: project_id,
	name: 'Bookings site',
	owner: { kind: 'factory', id: factory_id, name: factory.name },
	head: 'a1b2c3d4e5f60718293a4b5c6d7e8f9012345678',
	file_count: 6,
	size: 18400,
	created_at: at(3600),
	updated_at: at(0),
};

export const save: ProjectSave = {
	id: 'save-1',
	run_id: 'maya-2',
	commit_id: project.head ?? '',
	summary: 'Add a cancellation page and test it',
	file_count: 6,
	size: 18400,
	created_at: at(0),
};

export const files: ProjectFile[] = [
	{ path: 'src/routes/cancel/+page.svelte', size: 1900 },
	{ path: 'src/routes/api/cancel/+server.ts', size: 1100 },
	{ path: 'src/lib/bookings.ts', size: 2600 },
	{ path: 'tests/cancel.test.ts', size: 1700 },
	{ path: 'docs/cancelling.md', size: 800 },
	{ path: 'package.json', size: 600 },
];

export const cancel_page = `<script lang="ts">
	let code = $state('');
	let done = $state(false);

	async function cancel() {
		const res = await fetch('/api/cancel', {
			method: 'POST',
			body: JSON.stringify({ code }),
		});
		done = res.ok;
	}
</script>

<h1>Cancel your stay</h1>
<input bind:value={code} placeholder="Booking code" />
<button onclick={cancel}>Cancel booking</button>
{#if done}<p>Your booking is cancelled.</p>{/if}
`;

export const idle_status = (
	turns: FactoryActiveTurn[],
	has_project: boolean,
): FactoryStatus => ({
	turns,
	asks: [],
	rooms: [
		{
			thread_id,
			working: turns.some((t) => t.status === 'running'),
			waiting: turns.filter((t) => t.status === 'needs_input').length,
			last: null,
		},
	],
	cost: 0.42,
	cost_complete: true,
	project: has_project
		? {
				id: project_id,
				name: project.name,
				head: project.head,
				updated_at: project.updated_at,
			}
		: null,
});

/** The metrics tab is mounted but not shown: no work yet. */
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

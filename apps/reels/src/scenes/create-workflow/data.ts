import type {
	AgentSummary,
	RunDetail,
	RunEvent,
	RunEventData,
	RunFile,
	RunOutcome,
	StepResult,
	Workflow,
	WorkflowInput,
} from '@werkerai/domain';

export const run_id = 'run-price-watch';
export const workflow_id = 'wf-price-watch';
export const events_path = `/runs/${run_id}/events`;

export const request =
	'Every Monday, compare our competitors’ prices, chart what changed and write me a report.';

export const workflow_name = 'Weekly price watch';

const queued_at = '2026-11-30T09:00:00Z';

const base_run: RunDetail = {
	id: run_id,
	status: 'running',
	instructions: request,
	attempts: 1,
	queued_at,
	started_at: '2026-11-30T09:00:02Z',
	finished_at: null,
	steps_total: 4,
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
	shape: false,
};

/** The run while it is being created, on /new/<id>. */
export const creating_run: RunDetail = base_run;

/** The run once its work is saved, on /runs/<id>. */
export const saved_run: RunDetail = {
	...base_run,
	is_generating: false,
	workflow_id,
	workflow_name,
};

export const steps = [
	{
		name: 'Collect prices',
		agent: 'Price scout',
		instructions:
			'Read each competitor’s pricing page and list every plan with its price.',
	},
	{
		name: 'Compare with last week',
		agent: 'Analyst',
		instructions:
			'Match plans to last Monday’s prices and work out what moved.',
	},
	{
		name: 'Chart the changes',
		agent: 'Chart maker',
		instructions: 'Draw the price change per competitor as a chart.',
	},
	{
		name: 'Write the report',
		agent: 'Report writer',
		instructions:
			'Write a one-page report with the chart and what to do about it.',
	},
] as const;

export const snapshot: WorkflowInput = {
	steps: steps.map((step) => ({
		name: step.name,
		instructions: step.instructions,
		agent: {
			name: step.agent,
			instructions: step.instructions,
		},
	})),
};

let next_id = 1;

export const run_event = (
	kind: string,
	text: string,
	data: RunEventData | null,
): RunEvent => ({
	id: next_id++,
	at: queued_at,
	kind,
	text,
	data,
});

export const creation_line = (
	line: string,
	kind: 'thinking' | 'saying' | 'looking' | 'lookup',
	text: string,
	done: boolean,
): RunEvent =>
	run_event('creation', text, {
		type: 'creation',
		line,
		kind,
		text,
		done,
		looked: kind === 'looking' ? [{ connection: null }] : undefined,
	});

export const generated_event = (): RunEvent =>
	run_event(
		'generated',
		steps
			.map((s, i) => `${i + 1}. ${s.name}: ${s.instructions}`)
			.join('\n'),
		{
			type: 'generated',
			steps: steps.map((s) => ({
				name: s.name,
				instructions: s.instructions,
			})),
		},
	);

export const step_event = (
	index: number,
	change: 'started' | 'done',
): RunEvent =>
	run_event(
		'step',
		`Step ${index + 1} ${change}: ${steps[index].name}`,
		{ type: 'step', index, name: steps[index].name, change },
	);

export const outputs = [
	'Found 14 plans across 3 competitors: Brightly, Kestrel and Orbit.',
	'Kestrel Pro rose 12%, Brightly Team fell 8%. 11 plans unchanged.',
	'Chart saved: price change per competitor.',
	'Report written: 1 page, 3 recommended actions.',
];

export const output_event = (index: number): RunEvent =>
	run_event('step_output', outputs[index], {
		type: 'step_output',
		index,
		name: steps[index].name,
		summary: outputs[index],
	});

export const running_outcome: RunOutcome = {
	resumes: 0,
	status: 'running',
	result: null,
	error: null,
	needs: null,
	started_at: '2026-11-30T09:00:02Z',
	finished_at: null,
};

const chart = JSON.stringify({
	type: 'bar',
	title: 'Price change since last Monday (%)',
	x: 'competitor',
	y: ['change'],
	data: [
		{ competitor: 'Brightly', change: -8 },
		{ competitor: 'Kestrel', change: 12 },
		{ competitor: 'Orbit', change: 0 },
		{ competitor: 'Fernhill', change: 4 },
	],
});

export const result = [
	'**Kestrel raised Pro by 12%** and Brightly cut Team by 8%. Orbit did not move.',
	'',
	'```chart',
	chart,
	'```',
	'',
	'Suggested: hold our price, and watch Kestrel’s next move.',
].join('\n');

export const done_outcome: RunOutcome = {
	...running_outcome,
	status: 'done',
	result,
	finished_at: '2026-11-30T08:02:10Z',
};

export const csv_file: RunFile = {
	id: 'file-prices',
	position: 1,
	resume: 0,
	path: '/work/price-changes.csv',
	name: 'price-changes.csv',
	media_type: 'text/csv',
	size: 412,
};

export const csv_text = [
	'competitor,plan,last_week,this_week,change_pct',
	'Brightly,Team,49,45,-8',
	'Kestrel,Pro,79,89,12',
	'Orbit,Starter,19,19,0',
	'Fernhill,Plus,39,41,4',
].join('\n');

export const step_results: StepResult[] = steps.map(
	(step, position) => ({
		position,
		resume: 0,
		name: step.name,
		status: 'done',
		summary: outputs[position],
		reason: null,
		account: null,
		files: position === 1 ? [csv_file] : [],
	}),
);

const saved_at = '2026-11-30T09:00:06Z';

export const saved_workflow: Workflow = {
	id: workflow_id,
	name: workflow_name,
	description: request,
	steps: steps.map((step) => ({
		name: step.name,
		instructions: step.instructions,
		agent_id: `agent-${step.agent.toLowerCase().replace(/ /g, '-')}`,
		agent_name: step.agent,
	})),
	source_run_id: run_id,
	created_at: saved_at,
	updated_at: saved_at,
};

export const saved_agents: AgentSummary[] = saved_workflow.steps.map(
	(step) => ({
		id: step.agent_id,
		name: step.agent_name,
		instructions: step.instructions,
		task: step.instructions,
		created_at: saved_at,
		updated_at: saved_at,
		workflow_count: 1,
	}),
);

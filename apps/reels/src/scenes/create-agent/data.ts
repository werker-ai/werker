import type {
	CreationBrief,
	CreationQuestion,
	RunDetail,
	RunEvent,
	RunEventData,
	RunOutcome,
} from '@werkerai/domain';

export const run_id = 'feedback-run';
export const agent_id = 'feedback-agent';
export const events_path = `/runs/${run_id}/events`;

export const request =
	'Turn our messy CSV of customer feedback into a one-page summary of the main themes.';

const queued_at = '2026-11-30T09:00:00Z';

const base_run: RunDetail = {
	id: run_id,
	status: 'running',
	instructions: request,
	attempts: 1,
	queued_at,
	started_at: '2026-11-30T09:00:02Z',
	finished_at: null,
	steps_total: 0,
	steps_done: 0,
	is_workflow: false,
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
	resumes: 0,
	shape: true,
};

export const creating_run: RunDetail = base_run;

export const saved_run: RunDetail = {
	...base_run,
	is_generating: false,
	agent_id,
	agent_name: 'Feedback summariser',
};

export const question: CreationQuestion = {
	label: 'Audience',
	question: 'Who will read the summary?',
	example: null,
	recommended: 'The leadership team',
	options: ['The support team', 'The product team'],
};

export const brief: CreationBrief = {
	kind: 'agent',
	name: 'Feedback summariser',
	summary:
		'Reads a customer feedback CSV and writes a one-page summary of the main themes for the product team.',
	parts: [
		'Read the CSV and clean up duplicates and empty rows',
		'Group the comments into themes and count them',
		'Write a one-page summary with a quote for each theme',
	],
	done: [
		'The summary fits on one page',
		'Every theme has a count and a quote',
	],
	assumed: ['Comments are in English'],
};

let next_id = 1;

const event_text = (data: RunEventData) => {
	if (data.type === 'generating') return 'Planning the work';

	if (data.type === 'generated')
		return data.steps.map((s, i) => `${i + 1}. ${s.name}`).join('\n');

	return '';
};

export const event = (data: RunEventData): RunEvent => ({
	id: next_id++,
	at: queued_at,
	kind: 'creation',
	text: event_text(data),
	data,
});

export const line = (
	id: string,
	kind: 'saying' | 'looking' | 'asked' | 'brief' | 'lookup',
	text: string,
	done = true,
) => event({ type: 'creation', line: id, kind, text, done });

export const plain_event = (
	kind: string,
	text: string,
): RunEvent => ({
	id: next_id++,
	at: '2026-11-30T09:01:00Z',
	kind,
	text,
	data: null,
});

export const status = (
	state: Partial<RunOutcome> & Pick<RunOutcome, 'status'>,
): RunOutcome => ({
	result: null,
	error: null,
	needs: null,
	started_at: '2026-11-30T09:00:02Z',
	finished_at: null,
	...state,
});

export const result = `## Customer feedback: October

**212 comments, 5 themes**

| Theme | Comments | Share |
| --- | --- | --- |
| Slow exports | 64 | 30% |
| Confusing pricing page | 47 | 22% |
| Great support team | 41 | 19% |
| Missing dark mode | 33 | 16% |
| Mobile sign-in problems | 27 | 13% |

> "Exporting a report takes minutes, and I never know if it worked."

Fix exports first: it is the largest theme, and 9 of the 64 comments say they are thinking of leaving.`;

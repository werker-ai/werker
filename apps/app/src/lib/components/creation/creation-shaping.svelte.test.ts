import type {
	CreationBrief,
	CreationQuestion,
	RunDetail,
	RunEvent,
	RunOutcome,
} from '@werkerai/domain';
import * as Tooltip from '@werkerai/ui/tooltip';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import Fixture from './creation-view.test-fixture.svelte';

const mocks = vi.hoisted(() => ({
	goto: vi.fn(),
	refresh_run: vi.fn(),
	submitted: vi.fn(),
	start_creation: vi.fn(),
}));

vi.mock('$app/navigation', () => ({
	goto: mocks.goto,
	invalidate: mocks.refresh_run,
}));

vi.mock('#lib/remote/runs.remote.js', async () => {
	const { fake_form } =
		await import('./creation-forms.test-fixture.ts');

	return {
		cancel_run: vi.fn(),
		rerun_run: vi.fn(),
		start_creation: mocks.start_creation,
		answer_run: fake_form(mocks.submitted),
		answer_creation: fake_form(mocks.submitted),
		approve_brief: fake_form(mocks.submitted),
	};
});

const sources: TestEventSource[] = [];

class TestEventSource extends EventTarget {
	close = vi.fn();
	constructor(readonly url: string) {
		super();
		sources.push(this);
	}
	emit(kind: string, data: RunEvent | Partial<RunOutcome>) {
		this.dispatchEvent(
			new MessageEvent(kind, { data: JSON.stringify(data) }),
		);
	}
}

const run: RunDetail = {
	id: 'shaping',
	status: 'running',
	instructions: 'Make a factory for a to-do app in SvelteKit.',
	attempts: 1,
	queued_at: '2026-11-27T12:00:00Z',
	started_at: '2026-11-27T12:00:01Z',
	finished_at: null,
	steps_total: 0,
	steps_done: 0,
	is_workflow: true,
	is_generating: true,
	agent_id: null,
	agent_name: null,
	workflow_id: null,
	workflow_name: null,
	model_id: 'model',
	result: null,
	error: null,
	needs: null,
	archived_at: null,
	questions: null,
	resumes: 0,
	shape: true,
};

const questions: CreationQuestion[] = [
	{
		label: 'Storage',
		question: 'Where should tasks be kept?',
		example: null,
		recommended: 'In the browser',
		options: ['In a database'],
	},
	{
		label: 'Styling',
		question: 'How should it be styled?',
		example: 'Plain CSS',
		recommended: 'Tailwind CSS',
		options: [],
	},
];

const asking: RunDetail = {
	...run,
	status: 'needs_input',
	needs: 'Storage: Where should tasks be kept?',
	questions,
	shaping: { kind: 'factory', rounds: 1 },
	resumes: 1,
};

const brief: CreationBrief = {
	kind: 'factory',
	name: 'To-do app factory',
	summary: 'A team that builds and checks a SvelteKit to-do app.',
	parts: ['Lead: plans each request', 'Builder: writes the app'],
	done: ['The app builds.', 'Tasks can be added and ticked off.'],
	assumed: ['Tasks are kept in the browser.'],
};

const briefed: RunDetail = {
	...run,
	status: 'needs_input',
	needs: 'Brief',
	questions: null,
	shaping: {
		kind: 'factory',
		rounds: 1,
		answered: {
			questions,
			answers: ['In a database', 'Tailwind CSS'],
		},
		brief,
	},
	resumes: 2,
};

const step = () => page.getByTestId('shaping-step');

/**
 * Presses a button through the DOM: the DevTools dock of the test
 * server can lie over the foot of a long page.
 */
const press = async (name: string) => {
	const button = page.getByRole('button', { name });

	await expect.element(button).toBeVisible();

	const element = button.element();

	if (element instanceof HTMLElement) element.click();
};

beforeEach(() => {
	vi.clearAllMocks();
	sources.length = 0;
	vi.stubGlobal('EventSource', TestEventSource);
});

afterEach(() => {
	vi.unstubAllGlobals();
});

test('shaping starts at step 1 and says what it looks up', async () => {
	await render(Fixture, { run }, { wrapper: Tooltip.Provider });
	await expect
		.element(page.getByTestId('shaping-kind'))
		.toHaveTextContent('Shaping your work');
	await expect
		.element(step())
		.toHaveTextContent('Step 1 of 4 · Understand');
	await vi.waitFor(() => expect(sources).toHaveLength(1));
	sources[0].emit('run-event', {
		id: 1,
		at: run.queued_at,
		kind: 'creation',
		text: '',
		data: { type: 'generating' },
	});
	sources[0].emit('run-event', {
		id: 2,
		at: run.queued_at,
		kind: 'creation',
		text: '',
		data: {
			type: 'creation',
			line: '0.0.0',
			kind: 'lookup',
			text: 'the current SvelteKit version',
			done: false,
		},
	});
	await expect
		.element(
			page.getByText('Looking up the current SvelteKit version'),
		)
		.toBeVisible();
});

test('the question card has each recommendation picked, and any answer can be changed', async () => {
	await render(
		Fixture,
		{ run: asking },
		{ wrapper: Tooltip.Provider },
	);
	await expect
		.element(page.getByTestId('shaping-kind'))
		.toHaveTextContent('Shaping a factory');
	await expect
		.element(step())
		.toHaveTextContent('Step 2 of 4 · Questions');
	await expect
		.element(page.getByRole('radio', { name: /In the browser/ }))
		.toBeChecked();
	await expect
		.element(page.getByRole('radio', { name: /Tailwind CSS/ }))
		.toBeChecked();
	await expect
		.element(page.getByText('Recommended').first())
		.toBeVisible();

	await page.getByRole('radio', { name: 'In a database' }).click();
	await page
		.getByRole('radiogroup', { name: 'Styling' })
		.getByRole('radio', { name: 'Something else' })
		.click();
	await page
		.getByRole('textbox', { name: 'Styling: your answer' })
		.fill('Plain CSS');
	await press('Continue');
	expect(mocks.submitted).toHaveBeenCalledWith('shaping-1', {
		run_id: 'shaping',
		resumes: '1',
		'answers[0]': 'In a database',
		'answers[1]': 'Plain CSS',
	});
	// The brief is written next.
	await expect
		.element(step())
		.toHaveTextContent('Step 3 of 4 · Brief');
});

test('just do it now sends the recommended answers and starts', async () => {
	await render(
		Fixture,
		{ run: asking },
		{ wrapper: Tooltip.Provider },
	);
	await page.getByRole('button', { name: 'Just do it now' }).click();
	expect(mocks.submitted).toHaveBeenCalledWith('shaping-1', {
		run_id: 'shaping',
		resumes: '1',
		'answers[0]': 'In the browser',
		'answers[1]': 'Tailwind CSS',
		decision: 'start',
	});
	await expect
		.element(step())
		.toHaveTextContent('Step 4 of 4 · Start');
	await expect
		.element(page.getByRole('button', { name: 'Just do it now' }))
		.not.toBeInTheDocument();
});

test('the brief says what is made, what done means and what was assumed, and is approved with one button', async () => {
	await render(
		Fixture,
		{ run: briefed },
		{ wrapper: Tooltip.Provider },
	);
	await expect
		.element(page.getByRole('heading', { name: 'Check the brief' }))
		.toBeVisible();
	await expect
		.element(step())
		.toHaveTextContent('Step 3 of 4 · Brief');
	await expect
		.element(page.getByText('To-do app factory'))
		.toBeVisible();
	await expect
		.element(page.getByText('Builder: writes the app'))
		.toBeVisible();
	await expect
		.element(page.getByText('Tasks can be added and ticked off.'))
		.toBeVisible();
	await expect
		.element(page.getByText('Tasks are kept in the browser.'))
		.toBeVisible();
	await press('Approve and start');
	expect(mocks.submitted).toHaveBeenCalledWith('shaping-2', {
		run_id: 'shaping',
		resumes: '2',
	});
	await expect
		.element(step())
		.toHaveTextContent('Step 4 of 4 · Start');
});

test('just do it now at the brief approves it', async () => {
	await render(
		Fixture,
		{ run: briefed },
		{ wrapper: Tooltip.Provider },
	);
	await page.getByRole('button', { name: 'Just do it now' }).click();
	expect(mocks.submitted).toHaveBeenCalledWith(
		'shaping-2',
		expect.objectContaining({ run_id: 'shaping', resumes: '2' }),
	);
	await expect
		.element(step())
		.toHaveTextContent('Step 4 of 4 · Start');
});

test('from the brief the answers can be changed, with the earlier ones picked', async () => {
	await render(
		Fixture,
		{ run: briefed },
		{ wrapper: Tooltip.Provider },
	);
	await press('Change answers');
	await expect
		.element(page.getByRole('radio', { name: 'In a database' }))
		.toBeChecked();
	await page.getByRole('radio', { name: /In the browser/ }).click();
	await press('Continue');
	expect(mocks.submitted).toHaveBeenCalledWith('shaping-2', {
		run_id: 'shaping',
		resumes: '2',
		'answers[0]': 'In the browser',
		'answers[1]': 'Tailwind CSS',
	});
});

test('just do it now pressed while creation works is sent when it stops', async () => {
	mocks.start_creation.mockResolvedValue(true);
	await render(Fixture, { run }, { wrapper: Tooltip.Provider });
	await vi.waitFor(() => expect(sources).toHaveLength(1));
	await page.getByRole('button', { name: 'Just do it now' }).click();
	await expect
		.element(
			page.getByRole('button', {
				name: 'Starting as soon as it can',
			}),
		)
		.toBeVisible();
	expect(mocks.start_creation).not.toHaveBeenCalled();
	sources[0].emit('run-status', {
		status: 'needs_input',
		result: null,
		error: null,
		needs: 'Storage',
		questions,
		shaping: { kind: 'factory', rounds: 1 },
		resumes: 1,
	});
	await vi.waitFor(() =>
		expect(mocks.start_creation).toHaveBeenCalledExactlyOnceWith({
			run_id: 'shaping',
			resumes: '1',
		}),
	);
	await expect
		.element(step())
		.toHaveTextContent('Step 4 of 4 · Start');
});

test('a run queued without shaping shows no stages', async () => {
	await render(
		Fixture,
		{ run: { ...run, shape: false } },
		{ wrapper: Tooltip.Provider },
	);
	await expect
		.element(page.getByText('Read your request'))
		.not.toBeInTheDocument();
	await expect.element(step()).not.toBeInTheDocument();
});

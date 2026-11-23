import type {
	RunDetail,
	RunEvent,
	RunEventData,
	RunOutcome,
} from '@werkerai/domain';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import Fixture from './creation-view.test-fixture.svelte';

const mocks = vi.hoisted(() => ({
	goto: vi.fn(),
	refresh_run: vi.fn(),
	submitted: vi.fn(),
}));

vi.mock('$app/navigation', () => ({ goto: mocks.goto }));

vi.mock('#lib/runs.remote.js', () => ({
	get_run: vi.fn(() => ({ refresh: mocks.refresh_run })),
	cancel_run: vi.fn(),
	rerun_run: vi.fn(),
	answer_creation: {
		for: (key: string) => ({
			fields: {
				run_id: {
					as: (_type: string, value: string) => ({
						name: 'run_id',
						value,
					}),
				},
				resumes: {
					as: (_type: string, value: string) => ({
						name: 'resumes',
						value,
					}),
				},
				answers: [0, 1, 2, 3, 4].map((index) => ({
					as: () => ({ name: `answers[${index}]` }),
				})),
				allIssues: () => [],
			},
			pending: 0,
			enhance: (
				callback: (options: {
					submit: () => Promise<void>;
				}) => Promise<void>,
			) => ({
				onsubmit: (event: SubmitEvent) => {
					event.preventDefault();
					const form = event.currentTarget;

					if (!(form instanceof HTMLFormElement)) return;
					void callback({
						submit: async () => {
							mocks.submitted(
								key,
								Object.fromEntries(new FormData(form)),
							);
						},
					});
				},
			}),
		}),
	},
}));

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
	id: 'creating',
	status: 'running',
	instructions: 'Check my competitors’ prices every morning.',
	attempts: 1,
	queued_at: '2026-11-23T12:00:00Z',
	started_at: '2026-11-23T12:00:01Z',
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
	questions: null,
	resumes: 0,
};

let next_id = 1;

const event = (data: RunEventData): RunEvent => ({
	id: next_id++,
	at: run.queued_at,
	kind: 'creation',
	text: 'text is not read',
	data,
});

beforeEach(() => {
	vi.clearAllMocks();
	sources.length = 0;
	vi.stubGlobal('EventSource', TestEventSource);
});

afterEach(() => {
	vi.unstubAllGlobals();
});

test('a line that grows is replaced in place, and what was looked at is named', async () => {
	await render(Fixture, { run });
	await vi.waitFor(() => expect(sources).toHaveLength(1));
	expect(sources[0].url).toBe('/runs/creating/events');

	const source = sources[0];
	source.emit('run-event', event({ type: 'generating' }));
	source.emit(
		'run-event',
		event({
			type: 'creation',
			line: '0.0.0',
			kind: 'saying',
			text: 'Checking what',
			done: false,
		}),
	);
	await expect
		.element(page.getByText('Checking what', { exact: true }))
		.toBeVisible();
	source.emit(
		'run-event',
		event({
			type: 'creation',
			line: '0.0.0',
			kind: 'saying',
			text: 'Checking what Svelte offers.',
			done: true,
		}),
	);
	source.emit(
		'run-event',
		event({
			type: 'creation',
			line: '0.0.1',
			kind: 'looking',
			text: '',
			done: true,
			looked: [{ connection: null }, { connection: 'Svelte' }],
		}),
	);
	await expect
		.element(
			page.getByText('Checking what Svelte offers.', { exact: true }),
		)
		.toBeVisible();
	await expect
		.element(page.getByText('Checking what', { exact: true }))
		.not.toBeInTheDocument();
	await expect
		.element(page.getByText('Read your request'))
		.toBeVisible();
	await expect
		.element(page.getByText('Looked at your connections'))
		.toBeVisible();
	await expect
		.element(page.getByText('Looked at what Svelte offers'))
		.toBeVisible();
});

test('what creation asks is one field each, answered together', async () => {
	await render(Fixture, {
		run: {
			...run,
			status: 'needs_input',
			needs: 'Sites: Which sites?\nRates: What are your rates?',
			questions: [
				{
					label: 'Sites',
					question: 'Which five pricing pages?',
					example: 'https://example.com/pricing',
				},
				{
					label: 'Rates',
					question: 'What are your current rates?',
					example: null,
				},
			],
			resumes: 1,
		},
	});
	await expect
		.element(
			page.getByRole('heading', { name: 'A few details needed' }),
		)
		.toBeVisible();

	const sites = page.getByRole('textbox', { name: 'Sites' });
	const rates = page.getByRole('textbox', { name: 'Rates' });

	await expect
		.element(sites)
		.toHaveAttribute('placeholder', 'https://example.com/pricing');
	await expect
		.element(page.getByText('Which five pricing pages?'))
		.toBeVisible();
	await sites.fill('a.example, b.example');
	await rates.fill('10 a month');
	await page.getByRole('button', { name: 'Continue' }).click();
	expect(mocks.submitted).toHaveBeenCalledWith('creating-1', {
		run_id: 'creating',
		resumes: '1',
		'answers[0]': 'a.example, b.example',
		'answers[1]': '10 a month',
	});
	// Creation is followed again from the start once answered.
	await vi.waitFor(() => expect(sources).toHaveLength(2));
	expect(mocks.refresh_run).toHaveBeenCalledOnce();
});

test('a refusal says why, saves nothing and offers the request back', async () => {
	await render(Fixture, { run });
	await vi.waitFor(() => expect(sources).toHaveLength(1));

	const source = sources[0];
	source.emit(
		'run-event',
		event({
			type: 'creation',
			line: '0.1.0',
			kind: 'refused',
			text: 'Werker cannot send email yet.',
			done: true,
		}),
	);
	source.emit('run-status', {
		status: 'failed',
		result: null,
		error: 'Generation failed: Werker cannot send email yet.',
		needs: null,
	});
	await expect
		.element(
			page.getByRole('heading', { name: 'Can’t create this yet' }),
		)
		.toBeVisible();
	await expect
		.element(
			page.getByText('Werker cannot send email yet.', {
				exact: true,
			}),
		)
		.toBeVisible();
	await expect
		.element(page.getByRole('link', { name: 'Edit the request' }))
		.toHaveAttribute(
			'href',
			`/new?q=${encodeURIComponent(run.instructions)}`,
		);
	expect(source.close).toHaveBeenCalled();
	expect(mocks.goto).not.toHaveBeenCalled();
});

test('saved work opens its run page after a moment', async () => {
	await render(Fixture, { run });
	await vi.waitFor(() => expect(sources).toHaveLength(1));
	sources[0].emit(
		'run-event',
		event({
			type: 'generated',
			steps: [{ name: 'Check', instructions: 'Check prices' }],
		}),
	);
	expect(mocks.goto).not.toHaveBeenCalled();
	await expect
		.element(page.getByText(/Saved, with 1 step/))
		.toBeVisible();
	await vi.waitFor(
		() =>
			expect(mocks.goto).toHaveBeenCalledWith('/runs/creating', {
				replaceState: true,
			}),
		{ timeout: 4000 },
	);
});

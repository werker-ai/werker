import type {
	RunDetail,
	RunEvent,
	RunEventData,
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
		start_creation: vi.fn(),
		answer_run: fake_form(mocks.submitted),
		answer_creation: fake_form(mocks.submitted),
		approve_brief: fake_form(mocks.submitted),
	};
});

vi.mock('#lib/remote/admin.remote.js', () => ({
	get_connections: vi.fn(async () => [
		{
			id: 'c-tavily',
			adapter: 'http',
			base_url: 'https://api.tavily.com',
			created_at: '2026-11-23T00:00:00Z',
			name: 'Tavily',
			config: { service: 'tavily' },
			checked_at: null,
			check_error: null,
			capabilities: [],
		},
	]),
}));

vi.mock('#lib/remote/connections.remote.js', () => ({
	get_connection_adapters: vi.fn(async () => ({
		adapters: ['openai'],
		can_create: true,
		can_update: true,
		can_delete: true,
	})),
	create_connection: {},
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
	archived_at: null,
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
	await render(Fixture, { run }, { wrapper: Tooltip.Provider });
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

test('questions with nothing to recommend are free text, answered together', async () => {
	await render(
		Fixture,
		{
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
		},
		{ wrapper: Tooltip.Provider },
	);
	await expect
		.element(page.getByRole('heading', { name: 'A few questions' }))
		.toBeVisible();

	const sites = page.getByRole('textbox', {
		name: 'Sites: your answer',
	});

	const rates = page.getByRole('textbox', {
		name: 'Rates: your answer',
	});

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

test('Continue waits for an answer, and an email question says when the address is wrong', async () => {
	await render(
		Fixture,
		{
			run: {
				...run,
				status: 'needs_input',
				needs: 'Email: Which address?',
				questions: [
					{
						label: 'Email',
						question: 'Which address gets the summary?',
						example: null,
						format: 'email',
					},
				],
				resumes: 1,
			},
		},
		{ wrapper: Tooltip.Provider },
	);

	const email = page.getByRole('textbox', {
		name: 'Email: your answer',
	});

	const go = page.getByRole('button', { name: 'Continue' });

	await expect.element(go).toBeDisabled();
	await email.fill('my inbox');
	email.element().blur();
	await expect
		.element(
			page.getByText(
				'Enter an email address, like name@example.com.',
			),
		)
		.toBeVisible();
	await expect.element(go).toBeDisabled();
	await email.fill('ana@example.com');
	await expect.element(go).toBeEnabled();
});

test('a refusal says why, saves nothing and offers the request back', async () => {
	await render(Fixture, { run }, { wrapper: Tooltip.Provider });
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
	await render(Fixture, { run }, { wrapper: Tooltip.Provider });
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

const waiting_for_web: RunDetail = {
	...run,
	status: 'needs_input',
	needs: 'Not set up: web access.',
	setup: [
		{
			ability: 'web',
			hosts: ['linear.app'],
			connection: null,
			service: null,
			ready: false,
			missing: 'sandbox',
		},
	],
	resumes: 2,
};

test('what is not set up is named, with the services that would meet it', async () => {
	await render(
		Fixture,
		{ run: waiting_for_web, can_admin: true },
		{ wrapper: Tooltip.Provider },
	);
	await expect
		.element(page.getByRole('heading', { name: 'Not set up yet' }))
		.toBeVisible();
	await expect
		.element(page.getByText('Web access: linear.app'))
		.toBeVisible();
	// Services that read pages, without the one already connected.
	await expect
		.element(page.getByRole('button', { name: 'Connect Firecrawl' }))
		.toBeVisible();
	await expect
		.element(page.getByRole('button', { name: 'Connect Exa' }))
		.toBeVisible();
	await expect
		.element(page.getByRole('button', { name: 'Connect Tavily' }))
		.not.toBeInTheDocument();
	// Brave searches; it does not read pages.
	await expect
		.element(
			page.getByRole('button', { name: 'Connect Brave Search' }),
		)
		.not.toBeInTheDocument();
	await expect
		.element(
			page.getByRole('link', {
				name: 'Or set up the sandbox in Admin',
			}),
		)
		.toHaveAttribute('href', '/admin?tab=sandboxes');

	await page
		.getByRole('button', { name: 'Check again and continue' })
		.click();
	expect(mocks.submitted).toHaveBeenCalledWith(
		'creating-2',
		expect.objectContaining({ answer: 'Set up. Check again.' }),
	);
	await vi.waitFor(() => expect(sources).toHaveLength(2));
});

test('someone who cannot set it up is told an admin must', async () => {
	await render(
		Fixture,
		{ run: waiting_for_web },
		{ wrapper: Tooltip.Provider },
	);
	await expect
		.element(page.getByText('An admin needs to set this up.'))
		.toBeVisible();
	await expect
		.element(page.getByRole('button', { name: /^Connect / }))
		.not.toBeInTheDocument();
	await expect
		.element(page.getByRole('link', { name: /sandbox/ }))
		.not.toBeInTheDocument();
});

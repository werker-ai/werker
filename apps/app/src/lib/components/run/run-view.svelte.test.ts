import type { RunDetail, RunEvent } from '@werkerai/domain';
import * as Tooltip from '@werkerai/ui/tooltip';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import Fixture from './run-view.test-fixture.svelte';

const mocks = vi.hoisted(() => ({
	refresh_run: vi.fn(),
	refresh_workflow: vi.fn(),
	refresh_trace: vi.fn(),
}));

vi.mock('$app/navigation', () => ({
	invalidate: mocks.refresh_run,
	goto: vi.fn(),
}));

vi.mock('#lib/remote/runs.remote.js', () => ({
	get_run_workflow: vi.fn(() => ({
		refresh: mocks.refresh_workflow,
	})),
	get_run_steps: vi.fn(async () => []),
	cancel_run: vi.fn(),
	rerun_run: vi.fn(),
	answer_run: vi.fn(),
}));

vi.mock('#lib/remote/run-record.remote.js', () => ({
	get_run_usage: vi.fn(async () => []),
	get_run_interventions: vi.fn(async () => ({
		answers: 0,
		stops: 0,
		reruns: 0,
	})),
}));

vi.mock('#lib/remote/observability.remote.js', () => ({
	get_run_trace: vi.fn(() => ({ refresh: mocks.refresh_trace })),
}));

vi.mock('#lib/remote/scores.remote.js', () => ({
	get_run_scores: vi.fn(async () => []),
}));

// The trace itself is not under test here, only when it is read again.
vi.mock(
	'#lib/components/observability/trace/run-trace.svelte',
	() => import('./run-trace.test-fixture.svelte'),
);

const sources: TestEventSource[] = [];

class TestEventSource extends EventTarget {
	close = vi.fn();
	constructor(readonly url: string) {
		super();
		sources.push(this);
	}
	emit(
		kind: string,
		data:
			| RunEvent
			| Pick<RunDetail, 'status' | 'result' | 'error' | 'needs'>
			| Record<string, never>,
	) {
		this.dispatchEvent(
			new MessageEvent(kind, { data: JSON.stringify(data) }),
		);
	}
}

const first: RunDetail = {
	id: 'first',
	status: 'done',
	instructions: 'First task',
	attempts: 1,
	queued_at: '2026-11-10T12:00:00Z',
	started_at: '2026-11-10T12:00:01Z',
	finished_at: '2026-11-10T12:00:09Z',
	steps_total: 0,
	steps_done: 0,
	is_workflow: false,
	is_generating: false,
	agent_id: 'agent-a',
	agent_name: 'First agent',
	workflow_id: null,
	workflow_name: null,
	model_id: 'model',
	result: 'First result',
	error: null,
	needs: null,
	archived_at: null,
};

const second: RunDetail = {
	...first,
	id: 'second',
	agent_id: 'agent-b',
	agent_name: 'Second agent',
	status: 'running',
	finished_at: null,
	result: null,
};

beforeEach(() => {
	vi.clearAllMocks();
	sources.length = 0;
	vi.stubGlobal('EventSource', TestEventSource);
});

afterEach(() => {
	vi.unstubAllGlobals();
});

test('replayed generation events do not refresh definitions already loaded', async () => {
	await render(
		Fixture,
		{ first, second },
		{ wrapper: Tooltip.Provider },
	);
	await vi.waitFor(() => expect(sources).toHaveLength(1));
	sources[0].emit('run-event', {
		id: 1,
		at: first.queued_at,
		kind: 'generated',
		text: '1. Task: First task',
		data: {
			type: 'generated',
			steps: [{ name: 'Task', instructions: 'First task' }],
		},
	});
	await expect
		.element(
			page.getByRole('heading', { name: 'First agent', exact: true }),
		)
		.toBeVisible();
	expect(mocks.refresh_run).not.toHaveBeenCalled();
	expect(mocks.refresh_workflow).not.toHaveBeenCalled();
});

test('navigation under an async boundary closes the previous stream and drops its live result', async () => {
	await render(
		Fixture,
		{ first, second },
		{ wrapper: Tooltip.Provider },
	);
	await vi.waitFor(() => expect(sources).toHaveLength(1));
	const previous = sources[0];
	previous.emit('run-status', {
		status: 'done',
		result: 'Previous live result',
		error: null,
		needs: null,
	});
	await expect
		.element(page.getByText('Previous live result', { exact: true }))
		.toBeVisible();
	await page.getByRole('button', { name: 'Next run' }).click();
	await expect
		.element(
			page.getByRole('heading', {
				name: 'Second agent',
				exact: true,
			}),
		)
		.toBeVisible();
	await expect
		.element(page.getByText('Previous live result', { exact: true }))
		.not.toBeInTheDocument();
	expect(previous.close).toHaveBeenCalled();
	expect(sources.at(-1)?.url).toBe('/runs/second/events');
});

test('a waiting run keeps following status updates from another view', async () => {
	await render(
		Fixture,
		{ first: second, second },
		{ wrapper: Tooltip.Provider },
	);
	await vi.waitFor(() => expect(sources).toHaveLength(1));
	const source = sources[0];
	source.emit('run-status', {
		status: 'needs_input',
		result: null,
		error: null,
		needs: 'Which option?',
	});
	expect(source.close).not.toHaveBeenCalled();
	source.emit('run-status', {
		status: 'running',
		result: null,
		error: null,
		needs: null,
	});
	await expect
		.element(page.getByText('Which option?', { exact: true }))
		.not.toBeInTheDocument();
	expect(source.close).not.toHaveBeenCalled();
});

test('generation refreshes its pending definition only once', async () => {
	await render(
		Fixture,
		{
			first: {
				...first,
				status: 'running',
				is_generating: true,
				agent_id: null,
				agent_name: null,
				result: null,
			},
			second,
		},
		{ wrapper: Tooltip.Provider },
	);
	await vi.waitFor(() => expect(sources).toHaveLength(1));

	for (const id of [1, 2])
		sources[0].emit('run-event', {
			id,
			at: first.queued_at,
			kind: 'generated',
			text: '1. Task: First task',
			data: {
				type: 'generated',
				steps: [{ name: 'Task', instructions: 'First task' }],
			},
		});
	expect(mocks.refresh_run).toHaveBeenCalledOnce();
	expect(mocks.refresh_workflow).toHaveBeenCalledOnce();
});

test('reads the trace again when the stream says it was written', async () => {
	await render(
		Fixture,
		{
			first: { ...second, id: 'first' },
			second,
			view: 'trace',
		},
		{ wrapper: Tooltip.Provider },
	);
	await vi.waitFor(() => expect(sources).toHaveLength(1));

	sources[0].emit('run-trace', {});
	expect(mocks.refresh_trace).toHaveBeenCalledOnce();

	sources[0].emit('run-status', {
		status: 'done',
		result: 'Done',
		error: null,
		needs: null,
	});
	expect(mocks.refresh_trace).toHaveBeenCalledTimes(2);
});

test('leaves the trace alone while the Activity tab is open', async () => {
	await render(
		Fixture,
		{
			first: { ...second, id: 'first' },
			second,
		},
		{ wrapper: Tooltip.Provider },
	);
	await vi.waitFor(() => expect(sources).toHaveLength(1));

	sources[0].emit('run-trace', {});
	expect(mocks.refresh_trace).not.toHaveBeenCalled();
});

import type { RunEvent, RunOutcome } from '@werkerai/domain';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import { stopped } from './run-stream.svelte.ts';
import Fixture from './run-stream.test-fixture.svelte';

const mocks = vi.hoisted(() => ({
	refresh_run: vi.fn(),
	refresh_workflow: vi.fn(),
}));

vi.mock('$app/navigation', () => ({
	invalidate: mocks.refresh_run,
	goto: vi.fn(),
}));

vi.mock('#lib/remote/runs.remote.js', () => ({
	get_run_workflow: vi.fn(() => ({
		refresh: mocks.refresh_workflow,
	})),
}));

const sources: TestEventSource[] = [];

class TestEventSource extends EventTarget {
	close = vi.fn();
	constructor(readonly url: string) {
		super();
		sources.push(this);
	}
	emit(
		kind: string,
		data: RunEvent | RunOutcome | Record<string, never>,
	) {
		this.dispatchEvent(
			new MessageEvent(kind, { data: JSON.stringify(data) }),
		);
	}
}

const event = (id: number, text: string): RunEvent => ({
	id,
	at: '2026-11-24T10:00:00Z',
	kind: 'status',
	text,
	data: null,
});

const outcome = (status: RunOutcome['status']): RunOutcome => ({
	status,
	result: null,
	error: null,
	needs: null,
	started_at: '2026-11-24T10:00:00Z',
	finished_at: null,
});

const run = { id: 'run-1', is_generating: false };

beforeEach(() => {
	vi.clearAllMocks();
	sources.length = 0;
	vi.stubGlobal('EventSource', TestEventSource);
});

afterEach(() => {
	vi.unstubAllGlobals();
});

test('stopped means done, failed, cancelled or waiting for an answer', () => {
	expect(
		(['done', 'failed', 'cancelled', 'needs_input'] as const).map(
			stopped,
		),
	).toEqual([true, true, true, true]);
	expect((['queued', 'running'] as const).map(stopped)).toEqual([
		false,
		false,
	]);
});

test('keeps each event once, in the order sent, and the latest status', async () => {
	await render(Fixture, { run, on_trace: vi.fn() });
	await vi.waitFor(() => expect(sources).toHaveLength(1));
	expect(sources[0].url).toBe('/runs/run-1/events');

	await expect
		.element(page.getByText('Status: not sent'))
		.toBeVisible();

	sources[0].emit('run-event', event(1, 'Started'));
	sources[0].emit('run-event', event(2, 'Working'));
	// A reconnect replays what was already sent.
	sources[0].emit('run-event', event(1, 'Started'));
	sources[0].emit('run-status', outcome('running'));

	await expect
		.element(page.getByText('Started, Working', { exact: true }))
		.toBeVisible();
	await expect
		.element(page.getByText('Status: running'))
		.toBeVisible();
});

test('the trace is read again when it was written and when the run stops', async () => {
	const on_trace = vi.fn();

	await render(Fixture, { run, on_trace });
	await vi.waitFor(() => expect(sources).toHaveLength(1));

	sources[0].emit('run-status', outcome('running'));
	expect(on_trace).not.toHaveBeenCalled();

	sources[0].emit('run-trace', {});
	expect(on_trace).toHaveBeenCalledTimes(1);

	// Waiting for an answer stops the run but not the stream.
	sources[0].emit('run-status', outcome('needs_input'));
	expect(on_trace).toHaveBeenCalledTimes(2);
	expect(sources[0].close).not.toHaveBeenCalled();

	sources[0].emit('run-status', outcome('failed'));
	expect(on_trace).toHaveBeenCalledTimes(3);
	expect(sources[0].close).toHaveBeenCalledOnce();
});

test('after an answer it forgets what was sent, reads the run again and follows from the start', async () => {
	await render(Fixture, { run, on_trace: vi.fn() });
	await vi.waitFor(() => expect(sources).toHaveLength(1));

	sources[0].emit('run-event', event(1, 'Asked'));
	sources[0].emit('run-status', outcome('needs_input'));
	await expect
		.element(page.getByText('Status: needs_input'))
		.toBeVisible();

	await page.getByRole('button', { name: 'Answered' }).click();

	await expect
		.element(page.getByText('Status: not sent'))
		.toBeVisible();
	await expect
		.element(page.getByText('Asked', { exact: true }))
		.not.toBeInTheDocument();
	expect(mocks.refresh_run).toHaveBeenCalledOnce();
	await vi.waitFor(() => expect(sources).toHaveLength(2));
	expect(sources[0].close).toHaveBeenCalled();
	expect(sources[1].url).toBe('/runs/run-1/events');

	// The same events again are new to the stream that started over.
	sources[1].emit('run-event', event(1, 'Asked'));
	await expect
		.element(page.getByText('Asked', { exact: true }))
		.toBeVisible();
});

test('the stream is closed when the page leaves', async () => {
	const screen = await render(Fixture, { run, on_trace: vi.fn() });

	await vi.waitFor(() => expect(sources).toHaveLength(1));
	await screen.unmount();

	expect(sources[0].close).toHaveBeenCalledOnce();
});

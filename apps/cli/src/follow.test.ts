import type { RunDetail } from '@werkerai/domain';
import { beforeEach, expect, test, vi } from 'vitest';
import { Client } from './client.ts';
import { exit_codes } from './failure.ts';
import {
	follow_run,
	progress_line,
	run_code,
	run_lines,
} from './follow.ts';

const client = new Client({ url: 'http://localhost', key: 'k' });

const run: RunDetail = {
	id: 'run-id',
	status: 'done',
	instructions: 'Task',
	attempts: 1,
	queued_at: '',
	started_at: null,
	finished_at: null,
	is_workflow: true,
	is_generating: false,
	workflow_id: null,
	workflow_name: null,
	agent_id: null,
	agent_name: null,
	steps_total: 0,
	steps_done: 0,
	model_id: 'model',
	result: 'All done.',
	error: null,
	needs: null,
	archived_at: null,
};

beforeEach(() => {
	vi.restoreAllMocks();
	vi.spyOn(console, 'error').mockImplementation(() => {});
});

test.each([
	['done', exit_codes.ok],
	['failed', exit_codes.failed],
	['cancelled', exit_codes.failed],
	['needs_input', exit_codes.needs_answer],
	['running', null],
	['queued', null],
] as const)('%s exits with %s', (status, code) => {
	expect(run_code(status)).toBe(code);
});

test('a run is followed from its last event until it ends', async () => {
	const call = vi
		.spyOn(client, 'call')
		.mockResolvedValueOnce({
			events: [
				{ id: 4, kind: 'status', text: 'Started', data: null },
			],
			run: { status: 'running' },
		})
		.mockResolvedValueOnce({ events: [], run: { status: 'done' } })
		.mockResolvedValueOnce(run);

	expect(
		await follow_run(client, 'run-id', { timeout_s: 60, poll_ms: 1 }),
	).toEqual({ run, code: exit_codes.ok });
	expect(call).toHaveBeenNthCalledWith(2, 'runs.events', {
		run_id: 'run-id',
		after: 4,
	});
	expect(console.error).toHaveBeenCalledWith('Started');
});

test('following ends when the time is up, and says it is still going', async () => {
	vi.spyOn(client, 'call')
		.mockResolvedValueOnce({ events: [], run: { status: 'running' } })
		.mockResolvedValueOnce({ ...run, status: 'running' });

	expect(
		await follow_run(client, 'run-id', { timeout_s: 0 }),
	).toMatchObject({ code: exit_codes.still_going });
});

test('a run that asks says how to answer it', () => {
	const waiting = { ...run, status: 'needs_input' } as const;

	expect(
		run_lines({
			...waiting,
			questions: [
				{
					label: 'Tone',
					question: 'Which tone?',
					example: null,
					recommended: 'Plain',
				},
			],
		}),
	).toContain('1. Which tone? (recommended: Plain)');
	expect(
		run_lines({ ...waiting, needs: 'Which account?' }).join('\n'),
	).toContain('Answer: werker answer run-id');
	expect(
		run_lines({
			...waiting,
			shaping: {
				kind: 'agent',
				rounds: 1,
				brief: {
					kind: 'agent',
					name: 'Scout',
					summary: 'Looks around.',
					parts: [],
					done: [],
					assumed: [],
				},
			},
		}).join('\n'),
	).toContain('--approve');
});

const event = { id: 1, at: '', kind: 'status', text: 'claimed' };

test('progress is what the run does, not what its planner was told', () => {
	expect(progress_line({ ...event, data: null })).toBe('claimed');
	expect(
		progress_line({ ...event, kind: 'picked', data: null }),
	).toBeNull();

	const saying = {
		type: 'creation',
		line: 'a',
		kind: 'saying',
		text: 'I will look',
	} as const;

	expect(
		progress_line({ ...event, data: { ...saying, done: false } }),
	).toBeNull();
	expect(
		progress_line({ ...event, data: { ...saying, done: true } }),
	).toBe('I will look');
	expect(
		progress_line({
			...event,
			data: {
				type: 'generated',
				steps: [{ name: 'Read', instructions: 'A long prompt' }],
			},
		}),
	).toBe('Planned: Read');
});

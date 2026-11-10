import type { RunEvent } from '@werkerai/domain';
import { describe, expect, it } from 'vitest';
import { run_plan } from './run-steps.js';

let next_id = 1;
const event = (kind: string, text: string): RunEvent => ({
	id: next_id++,
	at: '2026-11-09T12:00:00.000Z',
	kind,
	text,
});

describe('run_plan', () => {
	it('reads the planned steps and their progress', () => {
		const plan = run_plan(
			[
				event('step', 'generating workflow'),
				event(
					'generated',
					'1. fetch: Fetch the metadata.\n2. write: Write a report\nto /work.',
				),
				event('step', 'step 1 "fetch" started'),
				event('step', 'step 1 "fetch" done'),
				event('step-output', 'fetch: { "name": "left-pad" }'),
				event('step', 'step 2 "write" started'),
			],
			'running',
		);
		expect(plan.generating).toBe(false);
		expect(plan.steps).toEqual([
			{
				index: 1,
				name: 'fetch',
				instructions: 'Fetch the metadata.',
				state: 'done',
				output: '{ "name": "left-pad" }',
				error: null,
			},
			{
				index: 2,
				name: 'write',
				instructions: 'Write a report\nto /work.',
				state: 'running',
				output: null,
				error: null,
			},
		]);
	});

	it('shows generation in progress, then nothing for a failed one', () => {
		expect(
			run_plan([event('step', 'generating workflow')], 'running')
				.generating,
		).toBe(true);
		const failed = run_plan(
			[
				event('step', 'generating workflow'),
				event('step', 'Generation failed: No workflow was defined.'),
			],
			'failed',
		);
		expect(failed).toEqual({ generating: false, steps: [] });
	});

	it('marks a failed step and settles running steps when the run ends', () => {
		const plan = run_plan(
			[
				event('generated', '1. a: First.\n2. b: Second.'),
				event('step', 'step 1 "a" failed: the sandbox timed out'),
				event('step', 'step 2 "b" started'),
			],
			'failed',
		);
		expect(plan.steps.map((s) => [s.state, s.error])).toEqual([
			['failed', 'the sandbox timed out'],
			['failed', null],
		]);
	});

	it('stopping clears generation and settles active or waiting steps without losing completed work', () => {
		expect(
			run_plan([event('step', 'generating workflow')], 'cancelled')
				.generating,
		).toBe(false);
		const plan = run_plan(
			[
				event('generated', '1. fetch: Fetch.\n2. write: Write.'),
				event('step', 'step 1 "fetch" done'),
				event('step', 'step 2 "write" needs input: Which website?'),
			],
			'cancelled',
		);
		expect(
			plan.steps.map((step) => [step.state, step.error]),
		).toEqual([
			['done', null],
			['cancelled', null],
		]);
	});

	it('gives agent runs no steps', () => {
		expect(
			run_plan(
				[event('pi.user', 'Reply ok.'), event('pi.assistant', 'ok')],
				'done',
			).steps,
		).toEqual([]);
	});
});

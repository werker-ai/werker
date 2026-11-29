import type { RunEvent, RunEventData } from '@werkerai/domain';
import { describe, expect, it } from 'vitest';
import { run_plan } from './steps.js';

let next_id = 1;

const event = (
	kind: string,
	text: string,
	data: RunEventData | null = null,
): RunEvent => ({
	id: next_id++,
	at: '2026-11-09T12:00:00.000Z',
	kind,
	text,
	data,
});

const generating = () =>
	event('step', 'generating work', { type: 'generating' });

const generated = (
	...steps: [name: string, instructions: string][]
) =>
	event('generated', 'text is not read', {
		type: 'generated',
		steps: steps.map(([name, instructions]) => ({
			name,
			instructions,
		})),
	});

const step = (
	index: number,
	name: string,
	change: Extract<RunEventData, { type: 'step' }>['change'],
	reason?: string,
) => {
	const data = { type: 'step', index, name, change } as const;

	return event(
		'step',
		'text is not read',
		reason ? { ...data, reason } : data,
	);
};

describe('run_plan', () => {
	it('reads the planned steps and their progress', () => {
		const plan = run_plan(
			[
				generating(),
				generated(
					['fetch', 'Fetch the metadata.'],
					['write', 'Write a report\nto /work.'],
				),
				step(0, 'fetch', 'started'),
				step(0, 'fetch', 'done'),
				event('step-output', 'text is not read', {
					type: 'step_output',
					index: 0,
					name: 'fetch',
					summary: '{ "name": "left-pad" }',
				}),
				step(1, 'write', 'started'),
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
				decision: null,
			},
			{
				index: 2,
				name: 'write',
				instructions: 'Write a report\nto /work.',
				state: 'running',
				output: null,
				error: null,
				decision: null,
			},
		]);
	});

	it('does not read step state from event text', () => {
		const plan = run_plan(
			[
				generated(['a', 'First.']),
				event('step', 'step 1 "a" done'),
				event('pi.assistant', 'step 1 "a" failed: not really'),
			],
			'running',
		);

		expect(plan.steps.map((s) => s.state)).toEqual(['pending']);
	});

	it('shows generation in progress, then nothing for a failed one', () => {
		expect(run_plan([generating()], 'running').generating).toBe(true);

		const failed = run_plan(
			[
				generating(),
				event('step', 'Generation failed: No workflow was defined.'),
			],
			'failed',
		);

		expect(failed).toEqual({ generating: false, steps: [] });
	});

	it('marks a failed step and settles running steps when the run ends', () => {
		const plan = run_plan(
			[
				generated(['a', 'First.'], ['b', 'Second.']),
				step(0, 'a', 'failed', 'the sandbox timed out'),
				step(1, 'b', 'started'),
			],
			'failed',
		);

		expect(plan.steps.map((s) => [s.state, s.error])).toEqual([
			['failed', 'the sandbox timed out'],
			['failed', null],
		]);
	});

	it('a step that starts again after an answer clears what it asked', () => {
		const plan = run_plan(
			[
				generated(['a', 'First.']),
				step(0, 'a', 'needs_input', 'Which website?'),
				step(0, 'a', 'started'),
			],
			'running',
		);

		expect(plan.steps.map((s) => [s.state, s.error])).toEqual([
			['running', null],
		]);
	});

	it('stopping clears generation and settles active or waiting steps without losing completed work', () => {
		expect(run_plan([generating()], 'cancelled').generating).toBe(
			false,
		);

		const plan = run_plan(
			[
				generated(['fetch', 'Fetch.'], ['write', 'Write.']),
				step(0, 'fetch', 'done'),
				step(1, 'write', 'needs_input', 'Which website?'),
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

	it('shows which way a decision went and the step it skipped', () => {
		const plan = run_plan(
			[
				generated(['find', 'Find PRs.'], ['review', 'Review.']),
				step(0, 'find', 'started'),
				step(0, 'find', 'done'),
				step(
					0,
					'find',
					'decided',
					'yes (0.90): skipped the next step',
				),
				step(1, 'review', 'skipped', 'step 1 decided: yes (0.90)'),
			],
			'done',
		);

		expect(plan.steps).toMatchObject([
			{
				state: 'done',
				decision: 'yes (0.90): skipped the next step',
			},
			{
				state: 'skipped',
				error: 'step 1 decided: yes (0.90)',
				decision: null,
			},
		]);
	});
});

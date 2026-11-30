import type { StepResult } from '@werkerai/domain';
import { expect, test } from 'vitest';
import { step_plan } from './step-plan.ts';

const steps = ['Search', 'Filter', 'Write'].map((name) => ({
	name,
	instructions: `${name} it`,
}));

const report = (
	position: number,
	status: StepResult['status'],
	resume = 0,
): StepResult => ({
	position,
	resume,
	name: steps[position]?.name ?? '',
	status,
	summary: '',
	reason: status === 'done' ? null : 'Which one?',
	account: null,
	files: [],
});

const states = (...input: Parameters<typeof step_plan>) =>
	step_plan(...input).steps.map((step) => step.state);

test('a workflow that has not run waits at every step', () => {
	expect(states(steps, [], null)).toEqual([
		'pending',
		'pending',
		'pending',
	]);
});

test('the first step without a report is the one a running run works on', () => {
	expect(states(steps, [report(0, 'done')], 'running')).toEqual([
		'done',
		'running',
		'pending',
	]);
});

test('a question shows with its text until it is answered', () => {
	const asked = [report(0, 'done'), report(1, 'needs_input')];

	expect(states(steps, asked, 'needs_input')).toEqual([
		'done',
		'needs_input',
		'pending',
	]);
	expect(step_plan(steps, asked, 'needs_input').steps[1]?.error).toBe(
		'Which one?',
	);
	expect(states(steps, asked, 'running')).toEqual([
		'done',
		'running',
		'pending',
	]);
});

test('only the last report of a step counts', () => {
	expect(
		states(
			steps,
			[
				report(0, 'done'),
				report(1, 'needs_input'),
				report(1, 'done', 1),
				report(2, 'done', 1),
			],
			'done',
		),
	).toEqual(['done', 'done', 'done']);
});

test('steps a finished run never reached were skipped, and of a stopped one stopped', () => {
	expect(states(steps, [report(0, 'done')], 'done')).toEqual([
		'done',
		'skipped',
		'skipped',
	]);
	expect(states(steps, [report(0, 'done')], 'cancelled')).toEqual([
		'done',
		'cancelled',
		'cancelled',
	]);
});

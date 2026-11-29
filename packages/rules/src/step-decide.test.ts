import {
	settled_answer,
	step_after,
	step_decide_request,
	step_decision,
	step_decision_text,
} from '@werkerai/rules';
import { expect, test } from 'vitest';

const decide = {
	question: 'Did it find any open pull requests?',
	if_true: 'It lists at least one.',
	if_false: 'It says there are none.',
	on_yes: 'skip_next',
	on_no: 'stop',
} as const;

test('asks one yes/no question about the step result only', () => {
	expect(
		step_decide_request(decide, {
			name: 'find',
			summary: ' Two open PRs. ',
		}),
	).toEqual({
		state: { step: 'find', result: 'Two open PRs.' },
		questions: {
			answer: {
				type: 'bool',
				instructions:
					'About `result`, what step `step` reported: Did it find any open pull requests?',
				criteria: {
					true: 'It lists at least one.',
					false: 'It says there are none.',
				},
			},
		},
	});
});

test('keeps both ends of a long result', () => {
	const summary = `start ${'x'.repeat(10_000)} end`;

	const { result } = step_decide_request(decide, {
		name: 'find',
		summary,
	}).state;

	expect(result.length).toBe(6000);
	expect(result.startsWith('start')).toBe(true);
	expect(result.endsWith('end')).toBe(true);
});

test('reads 0.3 and below as no, 0.7 and above as yes', () => {
	expect(
		[0, 0.3, 0.31, 0.5, 0.69, 0.7, 1, Number.NaN, 2].map(
			settled_answer,
		),
	).toEqual([
		'no',
		'no',
		'unsettled',
		'unsettled',
		'unsettled',
		'yes',
		'yes',
		'unsettled',
		'unsettled',
	]);
});

test('a clear answer takes its action; anything else goes on', () => {
	expect(step_decision(decide, 0.9).action).toBe('skip_next');
	expect(step_decision(decide, 0.1).action).toBe('stop');
	expect(step_decision(decide, 0.55)).toEqual({
		action: 'go_on',
		answer: 'unsettled',
		probability: 0.55,
	});
	expect(step_decision(decide, null)).toEqual({
		action: 'go_on',
		answer: 'none',
		probability: null,
	});
});

test('says which way it went and why', () => {
	expect(step_decision_text(step_decision(decide, 0.12))).toBe(
		'no (0.12): stopped the run',
	);
	expect(step_decision_text(step_decision(decide, 0.9))).toBe(
		'yes (0.90): skipped the next step',
	);
	expect(step_decision_text(step_decision(decide, 0.55))).toBe(
		'unsettled (0.55): went on',
	);
	expect(
		step_decision_text(
			step_decision(decide, null),
			'classify@1 is not bound',
		),
	).toBe('no answer (classify@1 is not bound): went on');
});

test('the step after: next, the one after that, or the end', () => {
	const steps = [{}, {}, {}, { for_each: 2 }];

	expect(step_after(steps, 0)).toBe(1);
	expect(step_after(steps, 0, 'skip_next')).toBe(2);
	expect(step_after(steps, 0, 'stop')).toBeNull();
	// Nothing runnable after: a for_each step or the end.
	expect(step_after(steps, 1, 'skip_next')).toBeNull();
	expect(step_after(steps, 2)).toBeNull();
	expect(step_after([{}, {}], 0, 'skip_next')).toBeNull();
});

import { expect, test } from 'vitest';
import {
	outcome_by_code,
	outcome_from_answers,
	outcome_request,
} from './run-outcome.ts';

const done = { status: 'done', quiet: false, asked: false };

test('code settles failed, waiting on the person and quiet runs', () => {
	expect(outcome_by_code({ ...done, status: 'failed' })).toBe(
		'failed',
	);
	expect(outcome_by_code({ ...done, status: 'needs_input' })).toBe(
		'blocked',
	);
	expect(outcome_by_code({ ...done, quiet: true })).toBe('quiet');
	expect(outcome_by_code(done)).toBeNull();
	expect(outcome_by_code({ ...done, asked: true })).toBeNull();
});

test('a clear yes labels the run; the unsettled band leaves it unlabelled', () => {
	expect(
		outcome_from_answers(done, { answered: 0.9, blocked: 0.1 }),
	).toBe('answered');
	expect(
		outcome_from_answers(done, { answered: 0.4, blocked: 0.8 }),
	).toBe('blocked');
	expect(
		outcome_from_answers(done, { answered: 0.55, blocked: 0.2 }),
	).toBeNull();
});

test('an ask is delegated only when the run clearly did not answer', () => {
	const asked = { ...done, asked: true };

	expect(
		outcome_from_answers(asked, { answered: 0.1, blocked: 0.05 }),
	).toBe('delegated');
	expect(
		outcome_from_answers(asked, { answered: 0.95, blocked: 0.02 }),
	).toBe('answered');
	expect(
		outcome_from_answers(asked, { answered: 0.5, blocked: 0.1 }),
	).toBeNull();
	expect(
		outcome_from_answers(done, { answered: 0.1, blocked: 0.1 }),
	).toBeNull();
});

test('the classifier is sent the request and the result only', () => {
	const request = outcome_request({
		request: 'Count.',
		result: '3',
		error: '',
	});

	expect(request.state).toEqual({
		request: 'Count.',
		result: '3',
		error: '',
	});
	expect(Object.keys(request.questions)).toEqual([
		'answered',
		'blocked',
	]);
});

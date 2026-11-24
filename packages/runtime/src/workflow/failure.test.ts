import { expect, test } from 'vitest';
import { failure_reason } from './failure.ts';

test('a run that ended with no reason is named by its status', () => {
	expect(failure_reason({ status: 'unanswered' })).toBe('unanswered');
	expect(failure_reason({ status: 'unanswered', reason: '' })).toBe(
		'unanswered',
	);
});

test('the reason replaces the status, and the detail follows it', () => {
	expect(
		failure_reason({
			status: 'unanswered',
			reason: 'model_error',
			detail: '429 Too Many Requests',
		}),
	).toBe('model_error: 429 Too Many Requests');
});

test('a reason or detail that is not text is given as JSON', () => {
	expect(
		failure_reason({
			status: 'unanswered',
			reason: { code: 7 },
			detail: { retry: [1, 2] },
		}),
	).toBe('{"code":7}: {"retry":[1,2]}');
});

test('a null detail adds nothing', () => {
	expect(
		failure_reason({
			status: 'unanswered',
			reason: 'aborted',
			detail: null,
		}),
	).toBe('aborted');
});

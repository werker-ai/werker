import { expect, test } from 'vitest';
import { retry_wait } from './email.ts';

const problem = { message: 'Busy.', retry: true };

test('waits longer before each retry, then gives up', () => {
	const wait = (attempt: number) =>
		retry_wait({ attempt, max_attempts: 3 }, problem);

	expect([1, 2, 3].map(wait)).toEqual([
		'1 minute',
		'10 minutes',
		null,
	]);
});

test('a problem that will not pass is not tried again', () => {
	expect(
		retry_wait(
			{ attempt: 1, max_attempts: 3 },
			{ ...problem, retry: false },
		),
	).toBeNull();
});

import { expect, test } from 'vitest';
import { account_limits, step_account } from './account.ts';

test('an account is trimmed, with empty and repeated lines dropped', () => {
	expect(
		step_account({
			checked: [
				' Ran the tests: 12 passed. ',
				'',
				'Ran the tests: 12 passed.',
			],
			worked_around: ['  Search failed; used the cached page.  '],
		}),
	).toEqual({
		checked: ['Ran the tests: 12 passed.'],
		assumed: [],
		worked_around: ['Search failed; used the cached page.'],
	});
});

test('an account with nothing in it is null', () => {
	expect(step_account({})).toBeNull();
	expect(
		step_account({
			checked: [' '],
			assumed: [],
			worked_around: [''],
		}),
	).toBeNull();
});

test('an account keeps at most the limit of lines, each cut to length', () => {
	const account = step_account({
		assumed: Array.from(
			{ length: account_limits.lines + 3 },
			(_, index) => `${index} ${'x'.repeat(1000)}`,
		),
	});

	expect(account?.assumed).toHaveLength(account_limits.lines);
	expect(account?.assumed[0]).toHaveLength(account_limits.characters);
});

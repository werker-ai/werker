import { expect, test } from 'vitest';
import { run_account } from './account.ts';

test('a run’s account is its steps’ accounts in order, each line once', () => {
	expect(
		run_account([
			{
				account: {
					checked: ['Fetched both pages.'],
					assumed: [],
					worked_around: ['No shell; compared by hand.'],
				},
			},
			{ account: null },
			{
				account: {
					checked: ['Fetched both pages.', 'Totals add up.'],
					assumed: ['Prices are in US dollars.'],
					worked_around: [],
				},
			},
		]),
	).toEqual({
		checked: ['Fetched both pages.', 'Totals add up.'],
		assumed: ['Prices are in US dollars.'],
		worked_around: ['No shell; compared by hand.'],
	});
});

test('a run whose steps gave no account has none', () => {
	expect(run_account([{ account: null }])).toBeNull();
	expect(run_account([])).toBeNull();
});

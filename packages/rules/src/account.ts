import type { StepAccount } from '@werkerai/domain';

/** Most lines kept in each part of an account, and their length. */
export const account_limits = { lines: 8, characters: 400 } as const;

const lines = (given: readonly string[] | undefined) =>
	[
		...new Set(
			(given ?? [])
				.map((line) =>
					line.trim().slice(0, account_limits.characters).trim(),
				)
				.filter(Boolean),
		),
	].slice(0, account_limits.lines);

/**
 * A step's account as it is kept: lines trimmed and cut to
 * `account_limits`, empty and repeated ones dropped. Null when nothing
 * is left, so "gave no account" has one form.
 */
export function step_account(given: {
	checked?: readonly string[] | undefined;
	assumed?: readonly string[] | undefined;
	worked_around?: readonly string[] | undefined;
}): StepAccount | null {
	const account = {
		checked: lines(given.checked),
		assumed: lines(given.assumed),
		worked_around: lines(given.worked_around),
	};

	return account.checked.length ||
		account.assumed.length ||
		account.worked_around.length
		? account
		: null;
}

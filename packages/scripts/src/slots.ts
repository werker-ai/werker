import { script_slots } from './limits.ts';

const running = new Map<string, number>();

/** Why a script was not started. */
export class ScriptsBusy extends Error {}

/**
 * Takes one of the places scripts run in, so nobody holds them all.
 * Returns what gives it back.
 */
export function take_slot(owner: string) {
	const mine = running.get(owner) ?? 0;

	const all = [...running.values()].reduce(
		(sum, count) => sum + count,
		0,
	);

	if (mine >= script_slots.each)
		throw new ScriptsBusy(
			'Your other scripts are still running. Try again when one ends.',
		);

	if (all >= script_slots.total)
		throw new ScriptsBusy(
			'Werker is running other scripts. Try again in a moment.',
		);

	running.set(owner, mine + 1);

	return () => {
		const left = (running.get(owner) ?? 1) - 1;

		if (left) running.set(owner, left);
		else running.delete(owner);
	};
}

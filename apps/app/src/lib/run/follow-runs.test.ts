import type { RunSummary } from '@werkerai/domain';
import type { Writable } from 'svelte/store';
import { expect, test, vi } from 'vitest';
import { follow_runs } from './follow-runs.ts';

type Activity = {
	connected: boolean;
	runs?: readonly RunSummary[];
	decisions?: readonly unknown[];
};

/** The store the module under test is given in place of the stream. */
type Fake = { store?: Writable<Activity> };

const activity = vi.hoisted(() => {
	const holder: Fake = {};

	return holder;
});

vi.mock('#lib/run/workspace-activity.js', async () => {
	const { writable } = await import('svelte/store');
	activity.store = writable<Activity>({ connected: false });

	return { workspace_activity: activity.store };
});

test('each change after the first list is told, and a decision alone is not a change', () => {
	const changed = vi.fn();
	const stop = follow_runs(changed);
	const first: RunSummary[] = [];
	const second: RunSummary[] = [];

	activity.store!.set({ connected: true, runs: first });
	activity.store!.update((state) => ({ ...state, decisions: [] }));
	expect(changed).not.toHaveBeenCalled();

	activity.store!.update((state) => ({ ...state, runs: second }));
	expect(changed).toHaveBeenCalledExactlyOnceWith(second, first);

	stop();
	activity.store!.update((state) => ({ ...state, runs: [] }));
	expect(changed).toHaveBeenCalledTimes(1);
});

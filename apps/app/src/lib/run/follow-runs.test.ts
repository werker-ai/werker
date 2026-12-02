import { expect, test, vi } from 'vitest';
import { follow_runs } from './follow-runs.ts';

const stream = vi.hoisted(() => ({
	values: [1, 2, 3],
	stopped: false,
}));

vi.mock('#lib/remote/runs.remote.js', () => ({
	watch_runs: async function* () {
		try {
			yield* stream.values;
			await new Promise(() => {});
		} finally {
			stream.stopped = true;
		}
	},
}));

test('each change after the first value is told', async () => {
	const changed = vi.fn();

	follow_runs(changed);

	await vi.waitFor(() => expect(changed).toHaveBeenCalledTimes(2));
});

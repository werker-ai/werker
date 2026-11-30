import { ask, type Answer, type Sent } from './handlers.ts';

export { fake_form } from './form.svelte.ts';

/**
 * Stand-ins for SvelteKit remote functions. A scene gives one handler
 * per function name; a query's handler may read `$state`, and the UI
 * then follows it.
 */
export const fake_query = (name: string) => (input?: Sent) => {
	const read = () => ask(name, input);

	// Read now, not in a microtask, so a derived tracks it even when the
	// query is awaited later (in a Promise.all).
	const result = new Promise<Answer>((done) => done(read()));

	// `current` is read again each time, and stays a getter.
	return Object.defineProperties(result, {
		current: { get: read },
		error: { value: undefined },
		loading: { value: false },
		ready: { value: true },
		connected: { value: true },
		refresh: { value: async () => {} },
		reconnect: { value: () => {} },
		set: { value: () => {} },
		withOverride: { value: () => ({}) },
		// A live query: its value once, then nothing more.
		[Symbol.asyncIterator]: {
			value: async function* () {
				yield read();
				await new Promise(() => {});
			},
		},
	});
};

export const fake_command = (name: string) => {
	const run = (input?: Sent) => {
		const result = Promise.resolve(ask(name, input));

		return Object.assign(result, { updates: () => result });
	};

	return Object.assign(run, { pending: 0 });
};

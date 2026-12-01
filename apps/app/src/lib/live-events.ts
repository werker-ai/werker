import { browser } from '$app/env';
import { readable } from 'svelte/store';

/** The latest value of each named event, and whether the stream is up. */
export type LiveEvents<Events> = Partial<Events> & {
	connected: boolean;
};

/**
 * A page's live feed from a server `event_stream`. The connection
 * opens with the first subscriber and closes with the last, so
 * leaving the page frees it at once.
 */
export function live_events<Events extends object>(
	url: string,
	names: readonly (keyof Events & string)[],
) {
	// SAFETY: every key of `Partial<Events>` is optional, so the state
	// with no event received yet is only `connected`.
	const initial = { connected: false } as LiveEvents<Events>;

	return readable<LiveEvents<Events>>(initial, (_set, update) => {
		if (!browser) return;

		const source = new EventSource(url);

		for (const name of names)
			source.addEventListener(name, (event: MessageEvent<string>) => {
				const value: unknown = JSON.parse(event.data);

				update((state) => ({
					...state,
					[name]: value,
					connected: true,
				}));
			});

		source.onopen = () =>
			update((state) => ({ ...state, connected: true }));
		source.onerror = () =>
			update((state) => ({ ...state, connected: false }));

		return () => source.close();
	});
}

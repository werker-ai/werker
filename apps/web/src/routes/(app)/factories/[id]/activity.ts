import { local_midnight } from '#lib/factory/status.js';
import { browser } from '$app/env';
import type {
	FactoryStatus,
	FactoryThread,
	StarterChangeState,
} from '@werkerai/domain';
import { readable } from 'svelte/store';

type Activity = {
	/** The latest change by asking, with what its run has said. */
	change?: StarterChangeState;
	threads?: FactoryThread[];
	status?: FactoryStatus;
	disconnected?: boolean;
};

/** Unsubscribing on factory change or unmount immediately frees the socket. */
export function factory_activity(id: string) {
	return readable<Activity>({}, (_set, update) => {
		if (!browser) return;

		// Today's cost counts from midnight where the page is.
		const source = new EventSource(
			`/factories/${encodeURIComponent(id)}/activity?since=${encodeURIComponent(local_midnight())}`,
		);

		source.addEventListener(
			'change',
			(event: MessageEvent<string>) => {
				const change: StarterChangeState = JSON.parse(event.data);
				update((state) => ({
					...state,
					change,
					disconnected: false,
				}));
			},
		);
		source.addEventListener(
			'threads',
			(event: MessageEvent<string>) => {
				const threads: FactoryThread[] = JSON.parse(event.data);
				update((state) => ({ ...state, threads }));
			},
		);
		source.addEventListener(
			'status',
			(event: MessageEvent<string>) => {
				const status: FactoryStatus = JSON.parse(event.data);
				update((state) => ({ ...state, status }));
			},
		);
		source.onerror = () =>
			update((state) => ({ ...state, disconnected: true }));

		return () => source.close();
	});
}

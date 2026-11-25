import { browser } from '$app/env';
import type {
	FactoryTeamSetup,
	FactoryThread,
	RunEvent,
} from '@werkerai/domain';
import { readable } from 'svelte/store';

type Activity = {
	team?: { setup: FactoryTeamSetup | null; events: RunEvent[] };
	threads?: FactoryThread[];
	disconnected?: boolean;
};

/** Unsubscribing on factory change or unmount immediately frees the socket. */
export function factory_activity(id: string) {
	return readable<Activity>({}, (_set, update) => {
		if (!browser) return;

		const source = new EventSource(
			`/factories/${encodeURIComponent(id)}/activity`,
		);

		source.addEventListener('team', (event: MessageEvent<string>) => {
			const team: Activity['team'] = JSON.parse(event.data);
			update((state) => ({ ...state, team, disconnected: false }));
		});
		source.addEventListener(
			'threads',
			(event: MessageEvent<string>) => {
				const threads: FactoryThread[] = JSON.parse(event.data);
				update((state) => ({ ...state, threads }));
			},
		);
		source.onerror = () =>
			update((state) => ({ ...state, disconnected: true }));

		return () => source.close();
	});
}

<script lang="ts">
	import TeamSetup from '#lib/components/factory/team-setup.svelte';
	import { get_factory } from '#lib/factories.remote.js';
	import {
		set_up_team,
		watch_team_setup,
	} from '#lib/factory-team.remote.js';
	import type { FactoryTeamSetup, RunEvent } from '@werkerai/domain';
	import { onMount, untrack, type ComponentProps } from 'svelte';

	type State = {
		setup: FactoryTeamSetup | null;
		events: readonly RunEvent[];
	};

	let {
		factory_id,
		initial,
		onstatus,
		...rest
	}: {
		factory_id: string;
		/** As the page was loaded with, until the live read arrives. */
		initial: State;
		/** Told each status the setup is seen in, to hold the composer. */
		onstatus: (status: FactoryTeamSetup['status'] | null) => void;
	} & Pick<
		ComponentProps<typeof TeamSetup>,
		'members' | 'show_team' | 'can_retry'
	> = $props();

	let live = $state<State | undefined>();
	const current = $derived(live ?? initial);

	// Follows the setup while the page is open. When one stops working
	// the team may have been rewritten, so the factory is read again.
	onMount(() => {
		const id = untrack(() => factory_id);
		const states = watch_team_setup(id)[Symbol.asyncIterator]();
		let mounted = true;
		let before = untrack(() => initial.setup?.status ?? null);

		void (async () => {
			try {
				for (;;) {
					const next = await states.next();

					if (next.done || !mounted) return;

					const status = next.value.setup?.status ?? null;

					live = next.value;
					onstatus(status);

					if (before === 'working' && status !== 'working')
						void get_factory(id).refresh();
					before = status;
				}
			} catch {
				// The stream failed for good (signed out, or no access):
				// the page keeps what it was loaded with.
			}
		})();

		return () => {
			mounted = false;
			void states.return?.(undefined);
		};
	});
</script>

<TeamSetup
	setup={current.setup}
	events={current.events}
	retry={() => set_up_team({ factory_id })}
	{...rest}
/>

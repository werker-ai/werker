<script lang="ts">
	import TeamSetup from '#lib/components/factory/team-setup.svelte';
	import { get_factory } from '#lib/factories.remote.js';
	import {
		set_up_team,
		watch_team_setup,
	} from '#lib/factory-team.remote.js';
	import type { FactoryTeamSetup, RunEvent } from '@werkerai/domain';
	import { onMount, untrack, type ComponentProps } from 'svelte';

	import { toStore } from 'svelte/store';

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
		let before = untrack(() => initial.setup?.status ?? null);
		// Unsubscribe immediately on navigation, even when an idle setup
		// won't produce another value to wake a pending iterator.next().
		return toStore(() => watch_team_setup(id).current).subscribe(
			(state) => {
				if (!state) return;
				const status = state.setup?.status ?? null;
				live = state;
				onstatus(status);
				if (before === 'working' && status !== 'working')
					void get_factory(id).refresh();
				before = status;
			},
		);
	});
</script>

<TeamSetup
	setup={current.setup}
	events={current.events}
	retry={() => set_up_team({ factory_id })}
	{...rest}
/>

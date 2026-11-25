<script lang="ts">
	import TeamSetup from '#lib/components/factory/team-setup.svelte';
	import { get_factory } from '#lib/factories.remote.js';
	import { set_up_team } from '#lib/factory-team.remote.js';
	import type { FactoryTeamSetup, RunEvent } from '@werkerai/domain';
	import { onMount, untrack, type ComponentProps } from 'svelte';

	import { toStore } from 'svelte/store';

	type State = {
		setup: FactoryTeamSetup | null;
		events: readonly RunEvent[];
	};

	let {
		factory_id,
		state,
		...rest
	}: {
		factory_id: string;
		state: State;
	} & Pick<
		ComponentProps<typeof TeamSetup>,
		'members' | 'show_team' | 'can_retry'
	> = $props();

	// The status is live. If setup finishes while this factory is open,
	// read the rewritten members; progress events alone need no refresh.
	onMount(() => {
		const id = untrack(() => factory_id);
		let previous = untrack(() => state.setup?.status);

		return toStore(() => state.setup?.status).subscribe((status) => {
			if (previous === 'working' && status !== 'working')
				void get_factory(id).refresh();
			previous = status;
		});
	});
</script>

<TeamSetup
	setup={state.setup}
	events={state.events}
	retry={() => set_up_team({ factory_id })}
	{...rest}
/>

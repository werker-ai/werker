<script lang="ts">
	import ConfirmAction from '#lib/components/data-table/confirm-action.svelte';
	import type { RowAction } from '#lib/components/data-table/types.js';
	import { get_archived } from '#lib/remote/saved-lifecycle.remote.js';
	import { goto, invalidateAll } from '$app/navigation';
	import type { CreationOutcome } from '@werkerai/domain';
	import { Button } from '@werkerai/ui/button';
	import { lifecycle_actions } from './lifecycle-actions.js';

	let {
		kind,
		id,
		name,
		archived = false,
	}: {
		kind: CreationOutcome;
		id: string;
		name: string;
		archived?: boolean;
	} = $props();

	let confirming = $state<RowAction>();
	const actions = $derived(
		lifecycle_actions(kind, { id, name }, refresh, archived),
	);

	async function refresh() {
		if (archived) {
			await get_archived(kind).refresh();
			await invalidateAll();
		} else {
			await goto(
				{
					factory: '/factories',
					agent: '/agents',
					workflow: '/workflows',
				}[kind],
				{ invalidateAll: true },
			);
		}
	}
</script>

{#each actions as action (action.label)}
	<Button
		size="sm"
		variant="outline"
		onclick={() => {
			if (action.confirm) confirming = action;
			else void action.run?.();
		}}>{action.label}</Button
	>
{/each}
<ConfirmAction bind:confirming />

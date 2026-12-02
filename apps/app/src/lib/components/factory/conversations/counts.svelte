<!-- How many of a factory's conversations wait for the person, and how many are worked on. -->
<script lang="ts">
	import { room_pill } from '#lib/factory/status.js';
	import { item_copy } from '#lib/messaging.js';
	import type { FactoryRoomState } from '@werkerai/domain';

	let { rooms }: { rooms: readonly FactoryRoomState[] } = $props();

	const count = (kind: 'waiting' | 'working') =>
		rooms.filter((room) => room_pill(room) === kind).length;

	const waiting = $derived(count('waiting'));
	const working = $derived(count('working'));
</script>

{#if waiting}
	<span class="font-medium text-warning">
		{item_copy.waiting(waiting)}
	</span>
{/if}
{#if working}
	<span class="font-medium text-info">
		{item_copy.working_on(working)}
	</span>
{/if}

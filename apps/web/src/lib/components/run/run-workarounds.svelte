<script lang="ts">
	import Hint from '#lib/components/hint.svelte';
	import { runs_copy } from '#lib/messaging.js';
	import TriangleAlertIcon from '@lucide/svelte/icons/triangle-alert';
	import { Badge } from '@werkerai/ui/badge';

	/**
	 * Marks a run whose steps said they worked around something, so a
	 * done run that needed workarounds does not look like a clean one.
	 * Shows nothing for a run with none.
	 */
	let { count }: { count: number | undefined } = $props();
</script>

{#if count}
	<Hint text={runs_copy.worked_around_title}>
		{#snippet child(props)}
			<Badge
				variant="outline"
				class="border-warning/60 text-warning"
				{...props}
			>
				<TriangleAlertIcon aria-hidden="true" />
				{runs_copy.worked_around(count)}
			</Badge>
		{/snippet}
	</Hint>
{/if}

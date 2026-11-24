<script lang="ts">
	import { Badge } from '#lib/components/ui/badge/index.js';
	import { runs_copy } from '#lib/messaging.js';
	import TriangleAlertIcon from '@lucide/svelte/icons/triangle-alert';

	/**
	 * Marks a run whose steps said they worked around something, so a
	 * done run that needed workarounds does not look like a clean one.
	 * Shows nothing for a run with none.
	 */
	let { count }: { count: number | undefined } = $props();
</script>

{#if count}
	<Badge
		variant="outline"
		class="border-warning/60 text-warning"
		title={runs_copy.worked_around_title}
	>
		<TriangleAlertIcon aria-hidden="true" />
		{runs_copy.worked_around(count)}
	</Badge>
{/if}

<!-- On a new factory's page: its team being fitted to its brief (the change creation queued, applied once proposed), or why that failed with the way to the Team page. A change asked for on the Team page shows nothing here. -->
<script lang="ts">
	import { team_page_copy as copy } from '#lib/messaging.js';
	import { slide_open } from '#lib/motion.js';
	import LoaderCircleIcon from '@lucide/svelte/icons/loader-circle';
	import TriangleAlertIcon from '@lucide/svelte/icons/triangle-alert';
	import type { StarterChangeState } from '@werkerai/domain';
	import * as Alert from '@werkerai/ui/alert';
	import { Button } from '@werkerai/ui/button';

	let {
		factory_id,
		state,
	}: {
		factory_id: string;
		/** The factory's latest change by asking, live. */
		state: StarterChangeState;
	} = $props();

	const change = $derived(
		state.change?.auto_apply ? state.change : null,
	);
</script>

{#if change?.status === 'working'}
	<p
		role="status"
		class="flex items-center gap-2 text-sm text-muted-foreground"
		transition:slide_open
	>
		<LoaderCircleIcon
			class="size-4 animate-spin motion-reduce:animate-none"
		/>
		{copy.fitting}
	</p>
{:else if change?.status === 'failed'}
	<div transition:slide_open>
		<Alert.Root variant="destructive">
			<TriangleAlertIcon />
			<Alert.Title>{copy.fit_failed}</Alert.Title>
			<Alert.Description class="grid gap-2">
				{#if change.error}
					<p class="wrap-anywhere whitespace-pre-wrap">
						{change.error}
					</p>
				{/if}
				<p>{copy.fit_failed_hint}</p>
				<div>
					<Button
						variant="outline"
						size="sm"
						href={`/factories/${factory_id}/team`}
					>
						{copy.open_team}
					</Button>
				</div>
			</Alert.Description>
		</Alert.Root>
	</div>
{/if}

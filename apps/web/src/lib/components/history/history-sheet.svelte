<script lang="ts">
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Sheet from '#lib/components/ui/sheet/index.js';
	import { history_copy as copy } from '#lib/messaging.js';
	import HistoryIcon from '@lucide/svelte/icons/history';
	import type { VersionedType } from '@werkerai/domain';
	import HistoryEntries from './history-entries.svelte';

	/**
	 * A History button that opens a definition's versions beside the
	 * page. They are read only when it is opened.
	 */
	let {
		type,
		id,
		can_restore,
	}: { type: VersionedType; id: string; can_restore: boolean } =
		$props();

	let open = $state(false);
</script>

<Sheet.Root bind:open>
	<Sheet.Trigger>
		{#snippet child({ props })}
			<Button {...props} variant="outline" size="sm">
				<HistoryIcon />{copy.open}
			</Button>
		{/snippet}
	</Sheet.Trigger>
	<Sheet.Content class="w-full gap-0 sm:max-w-[min(56rem,70vw)]">
		<Sheet.Header class="border-b pe-12">
			<Sheet.Title>{copy.title}</Sheet.Title>
			<Sheet.Description>{copy.descriptions[type]}</Sheet.Description>
		</Sheet.Header>
		<div class="min-h-0 flex-1 overflow-y-auto px-4">
			{#if open}
				{#key `${type}:${id}`}
					<svelte:boundary>
						<HistoryEntries {type} {id} {can_restore} />
						{#snippet pending()}
							<p
								role="status"
								class="py-4 text-sm text-muted-foreground"
							>
								{copy.loading}
							</p>
						{/snippet}
						{#snippet failed()}
							<p
								role="status"
								class="py-4 text-sm text-muted-foreground"
							>
								{copy.failed}
							</p>
						{/snippet}
					</svelte:boundary>
				{/key}
			{/if}
		</div>
	</Sheet.Content>
</Sheet.Root>

<script lang="ts">
	import ConnectionForm from '#lib/components/admin/connections/form.svelte';
	import GithubAppPanel from '#lib/components/admin/connections/github-app-panel.svelte';
	import ServiceLogo from '#lib/components/admin/connections/service-logo.svelte';
	import {
		service_text,
		type ServiceEntry,
	} from '#lib/connections/catalog.js';
	import { connection_copy } from '#lib/messaging.js';
	import CheckIcon from '@lucide/svelte/icons/check';
	import type { ConnectionSummary } from '@werkerai/domain';
	import * as Dialog from '@werkerai/ui/dialog';
	import { toast } from 'svelte-sonner';

	/**
	 * The dialog that connects a service or edits a saved connection:
	 * what the connection gives agents, then the service's own form.
	 * Open while `target` is set; it clears `target` when it closes or
	 * the connection is saved.
	 */
	let {
		target = $bindable(),
	}: {
		/** The service being connected, or the connection being edited. */
		target: {
			entry: ServiceEntry;
			connection?: ConnectionSummary;
		} | null;
	} = $props();
</script>

<Dialog.Root
	open={target !== null}
	onOpenChange={(open) => {
		if (!open) target = null;
	}}
>
	<Dialog.Content class="max-h-[90dvh] overflow-y-auto">
		{#if target}
			{const text = $derived(service_text(target.entry))}
			<Dialog.Header>
				<div class="flex items-center gap-3 text-start">
					<ServiceLogo entry={target.entry} />
					<div class="grid gap-1">
						<Dialog.Title>
							{target.connection
								? connection_copy.manage_service(text.name)
								: connection_copy.connect_service(text.name)}
						</Dialog.Title>
						<Dialog.Description>
							{target.connection
								? connection_copy.edit_description
								: text.description}
						</Dialog.Description>
					</div>
				</div>
			</Dialog.Header>
			<ul class="grid gap-1.5 rounded-lg bg-muted/50 p-3 text-sm">
				{#each target.entry.access as kind (kind)}
					<li class="flex gap-2">
						<CheckIcon
							class="mt-0.5 size-4 shrink-0 text-muted-foreground"
							aria-hidden="true"
						/>
						{connection_copy.access_detail[kind]}
					</li>
				{/each}
			</ul>
			{#if target.entry.id === 'github-app'}
				<GithubAppPanel connection={target.connection} />
			{:else}
				{#key `${target.entry.id}:${target.connection?.id ?? ''}`}
					<ConnectionForm
						entry={target.entry}
						connection={target.connection}
						onsaved={() => {
							target = null;
							toast.success(connection_copy.saved);
						}}
					/>
				{/key}
			{/if}
		{/if}
	</Dialog.Content>
</Dialog.Root>

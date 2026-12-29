<script lang="ts">
	import ServiceLogo from '#lib/components/admin/connections/service-logo.svelte';
	import {
		service_categories,
		service_keywords,
		service_text,
		type ServiceEntry,
	} from '#lib/connections/catalog.js';
	import { connection_copy } from '#lib/messaging.js';
	import CheckIcon from '@lucide/svelte/icons/check';
	import { Badge } from '@werkerai/ui/badge';
	import * as Command from '@werkerai/ui/command';

	/**
	 * The service catalogue as command groups, one per category, for a
	 * `Command.List`. Give the command `words_filter` so its search
	 * narrows by name, description, category and access.
	 */
	let {
		catalog,
		connected,
		onpick,
	}: {
		catalog: readonly ServiceEntry[];
		/** How many saved connections each entry ID has. */
		connected?: Readonly<Record<string, number>>;
		onpick: (entry: ServiceEntry) => void;
	} = $props();

	const groups = $derived(
		service_categories
			.map((name) => ({
				name,
				entries: catalog.filter((entry) => entry.category === name),
			}))
			.filter((group) => group.entries.length > 0),
	);
</script>

{#each groups as group (group.name)}
	<Command.Group heading={connection_copy.categories[group.name]}>
		{#each group.entries as entry (entry.id)}
			{const text = $derived(service_text(entry))}
			{const count = $derived(connected?.[entry.id] ?? 0)}
			<Command.Item
				value={entry.id}
				keywords={service_keywords(entry)}
				onSelect={() => onpick(entry)}
			>
				<ServiceLogo {entry} class="size-8" />
				<div class="grid min-w-0 flex-1 gap-0.5">
					<span class="truncate font-medium">{text.name}</span>
					<span class="truncate text-xs text-muted-foreground">
						{text.description}
					</span>
				</div>
				{#if count > 0}
					<Badge variant="secondary">
						<CheckIcon aria-hidden="true" />
						{connection_copy.in_use(count)}
					</Badge>
				{/if}
			</Command.Item>
		{/each}
	</Command.Group>
{/each}

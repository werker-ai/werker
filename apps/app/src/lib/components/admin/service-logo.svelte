<script lang="ts">
	import type { ServiceEntry } from '#lib/connections/catalog.js';
	import { service_logos } from '#lib/connections/service-logos.js';
	import BookOpenIcon from '@lucide/svelte/icons/book-open';
	import BoxIcon from '@lucide/svelte/icons/box';
	import BriefcaseIcon from '@lucide/svelte/icons/briefcase';
	import CloudIcon from '@lucide/svelte/icons/cloud';
	import CodeIcon from '@lucide/svelte/icons/code';
	import GlobeIcon from '@lucide/svelte/icons/globe';
	import MessageSquareIcon from '@lucide/svelte/icons/message-square';
	import SearchIcon from '@lucide/svelte/icons/search';
	import { cn } from '@werkerai/ui/utils';

	/** A service's brand mark in a tile, or its category's icon. */
	let {
		entry,
		class: class_name,
	}: { entry: ServiceEntry; class?: string } = $props();

	const icons = {
		models: BoxIcon,
		code: CodeIcon,
		messaging: MessageSquareIcon,
		business: BriefcaseIcon,
		cloud: CloudIcon,
		web: SearchIcon,
		docs: BookOpenIcon,
		custom: GlobeIcon,
	};

	const logo = $derived(
		entry.logo ? service_logos[entry.logo] : undefined,
	);

	const fallback = $derived({ icon: icons[entry.category] });
</script>

<span
	class={cn(
		'flex size-10 shrink-0 items-center justify-center rounded-lg border bg-muted/50 text-foreground',
		class_name,
	)}
	aria-hidden="true"
>
	{#if logo}
		<span
			class="size-5 bg-current"
			style:mask={`url("${logo}") center / contain no-repeat`}
		></span>
	{:else}
		<fallback.icon class="size-5 text-muted-foreground" />
	{/if}
</span>

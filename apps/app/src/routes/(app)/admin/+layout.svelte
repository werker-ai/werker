<script lang="ts">
	import WorkspaceName from '#lib/components/admin/workspace-name.svelte';
	import PageFrame from '#lib/components/page/frame.svelte';
	import PageHeader from '#lib/components/page/header.svelte';
	import { admin_sections } from '#lib/components/shell/nav-items.js';
	import { admin_copy, product } from '#lib/messaging.js';
	import { page } from '$app/state';
	import ShieldIcon from '@lucide/svelte/icons/shield';
	import { Badge } from '@werkerai/ui/badge';

	let { data, children } = $props();

	const section = $derived(
		admin_sections.find(
			(item) => page.route.id === `/(app)/admin/${item.slug}`,
		),
	);
</script>

<svelte:head>
	<title>
		{section ? `${section.title} | ` : ''}{admin_copy.title} |
		{product.name}
	</title>
</svelte:head>

<!-- Each section is its own page; the sidebar lists them under Admin. -->
<PageFrame width={section?.wide ? 'full' : 'page'}>
	<PageHeader title={section?.title ?? admin_copy.title}>
		{#snippet facts()}
			<WorkspaceName name={data.membership?.workspace_name ?? ''} />
		{/snippet}
		{#snippet actions()}
			<Badge variant="outline" class="gap-1.5 py-1">
				<ShieldIcon />
				{admin_copy.your_role}: {data.membership?.role}
			</Badge>
		{/snippet}
	</PageHeader>

	{@render children()}
</PageFrame>

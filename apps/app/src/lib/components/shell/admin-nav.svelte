<!-- Admin's sections under Admin in the sidebar, with their counts. -->
<script lang="ts">
	import { admin_badges } from '#lib/components/shell/admin-badges.js';
	import { admin_nav_sections } from '#lib/components/shell/nav-items.js';
	import { admin_copy } from '#lib/messaging.js';
	import {
		get_connections,
		get_members,
		get_models,
	} from '#lib/remote/admin.remote.js';
	import { page } from '$app/state';
	import * as Sidebar from '@werkerai/ui/sidebar';

	let { instance_admin }: { instance_admin: boolean } = $props();

	// Not awaited: the sections show at once, their counts when they come.
	// The section pages share these queries, so a change there shows here.
	const members = $derived(get_members());
	const connections = $derived(get_connections());
	const models = $derived(get_models());

	const badges = $derived(
		admin_badges({
			members: members.current,
			connections: connections.current,
			models: models.current,
		}),
	);
</script>

<Sidebar.MenuSub>
	{#each admin_nav_sections(instance_admin) as section (section.href)}
		{@const badge = badges[section.slug]}
		<Sidebar.MenuSubItem>
			<Sidebar.MenuSubButton
				href={section.href}
				isActive={page.url.pathname === section.href}
				aria-current={page.url.pathname === section.href
					? 'page'
					: undefined}
				class="pe-8"
			>
				<span>{section.title}</span>
			</Sidebar.MenuSubButton>
			{#if badge}
				<Sidebar.MenuBadge
					class={[
						'top-1',
						badge.attention > 0 && 'bg-warning/15 text-warning',
					]}
				>
					{badge.count}
					{#if badge.attention > 0}
						<span class="sr-only">
							{admin_copy.needs_attention(badge.attention)}
						</span>
					{/if}
				</Sidebar.MenuBadge>
			{/if}
		</Sidebar.MenuSubItem>
	{/each}
</Sidebar.MenuSub>

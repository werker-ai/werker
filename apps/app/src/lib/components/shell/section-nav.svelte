<!--
	A page's sections under its item in the sidebar, each its own route,
	with an optional count beside it.
-->
<script lang="ts">
	import type { AdminBadge } from '#lib/components/shell/admin-badges.js';
	import { admin_copy } from '#lib/messaging.js';
	import { page } from '$app/state';
	import * as Sidebar from '@werkerai/ui/sidebar';

	let {
		sections,
		badges = {},
		search = '',
	}: {
		sections: readonly {
			slug: string;
			title: string;
			href: string;
		}[];
		badges?: Readonly<Partial<Record<string, AdminBadge>>>;
		/** Kept on every link, such as the range a page shows. */
		search?: string;
	} = $props();
</script>

<Sidebar.MenuSub>
	{#each sections as section (section.href)}
		{const badge = $derived(badges[section.slug])}
		{const current = $derived(page.url.pathname === section.href)}
		<Sidebar.MenuSubItem>
			<Sidebar.MenuSubButton
				href={`${section.href}${search}`}
				isActive={current}
				aria-current={current ? 'page' : undefined}
				class={badge && 'pe-8'}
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

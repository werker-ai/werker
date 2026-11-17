<script lang="ts">
	import * as Sidebar from '#lib/components/ui/sidebar/index.js';
	import { watch_factories } from '#lib/factories.remote.js';
	import { factories_copy } from '#lib/messaging.js';

	let { pathname }: { pathname: string } = $props();

	const data = $derived(await watch_factories());
</script>

{#each data.factories as factory (factory.id)}
	{@const href = `/factories/${factory.id}`}
	{@const active =
		pathname === href || pathname.startsWith(`${href}/`)}
	<Sidebar.MenuSubItem>
		<Sidebar.MenuSubButton
			{href}
			isActive={active}
			aria-current={active ? 'page' : undefined}
			title={factory.name}
			class="data-[active=true]:font-medium"
		>
			<span>{factory.name}</span>
		</Sidebar.MenuSubButton>
	</Sidebar.MenuSubItem>
{:else}
	<Sidebar.MenuSubItem>
		<p class="px-2 py-1 text-xs text-muted-foreground">
			{factories_copy.empty}
		</p>
	</Sidebar.MenuSubItem>
{/each}

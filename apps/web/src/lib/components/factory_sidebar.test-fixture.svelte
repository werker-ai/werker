<script lang="ts">
	import * as Sidebar from '#lib/components/ui/sidebar/index.js';
	import '../../routes/layout.css';
	import FactorySidebarNav from './factory_sidebar_nav.svelte';

	let {
		pathname = '/factories',
		enabled = true,
	}: {
		pathname?: string;
		enabled?: boolean;
	} = $props();
</script>

<Sidebar.Provider>
	<Sidebar.Root collapsible="icon">
		<Sidebar.Content>
			<Sidebar.Group>
				<Sidebar.Menu>
					<FactorySidebarNav {pathname} {enabled} />
				</Sidebar.Menu>
			</Sidebar.Group>
		</Sidebar.Content>
	</Sidebar.Root>
	<Sidebar.Inset>
		<Sidebar.Trigger />
	</Sidebar.Inset>
</Sidebar.Provider>

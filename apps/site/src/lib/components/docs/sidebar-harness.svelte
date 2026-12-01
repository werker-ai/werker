<!-- For tests: the sidebar inside the provider it needs. -->
<script lang="ts">
	import * as Sidebar from '@werkerai/ui/sidebar';
	import type { ComponentProps } from 'svelte';
	import DocSidebar from './sidebar.svelte';

	let props: ComponentProps<typeof DocSidebar> = $props();
</script>

<Sidebar.Provider>
	<DocSidebar {...props} />
</Sidebar.Provider>

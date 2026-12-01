<!-- The header and footer around every page but the docs. -->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import SiteFooter from './site-footer.svelte';
	import SiteHeader from './site-header.svelte';

	let { children }: { children: Snippet } = $props();
</script>

<!-- The footer stays at the bottom of a page shorter than the screen. -->
<div class="flex min-h-dvh flex-col">
	<SiteHeader />
	<div id="content" class="flex-1">
		{@render children()}
	</div>
	<SiteFooter />
</div>

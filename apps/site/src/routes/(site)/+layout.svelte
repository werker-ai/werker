<script lang="ts">
	import SiteFrame from '#lib/components/site-frame.svelte';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();
</script>

<SiteFrame>
	{@render children()}
</SiteFrame>

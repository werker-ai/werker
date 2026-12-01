<script lang="ts">
	import SiteFooter from '#lib/components/site-footer.svelte';
	import SiteHeader from '#lib/components/site-header.svelte';
	import { chrome_copy } from '#lib/messaging.ts';
	import { report_visit } from '#lib/visit.ts';
	import { dev } from '$app/env';
	import { afterNavigate } from '$app/navigation';
	import '@fontsource-variable/space-grotesk';
	import { ModeWatcher } from 'mode-watcher';
	import type { Snippet } from 'svelte';
	import './layout.css';

	let { children }: { children: Snippet } = $props();

	// The first page of a visit carries where the visitor came from;
	// later pages were reached from this site.
	afterNavigate(({ from, to }) => {
		if (dev || !to) return;

		report_visit(to.url.pathname, from ? '' : document.referrer);
	});
</script>

<ModeWatcher />
<a
	href="#content"
	class="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-10 focus:rounded-md focus:bg-background focus:px-3 focus:py-2"
>
	{chrome_copy.skip}
</a>
<!-- The footer stays at the bottom of a page shorter than the screen. -->
<div class="flex min-h-dvh flex-col">
	<SiteHeader />
	<div id="content" class="flex-1">
		{@render children()}
	</div>
	<SiteFooter />
</div>

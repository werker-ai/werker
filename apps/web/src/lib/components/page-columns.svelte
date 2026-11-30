<!-- What a page is about, with what goes beside it; under it on a narrow screen. -->
<script lang="ts">
	import type { Snippet } from 'svelte';

	let { children, side }: { children: Snippet; side: Snippet } =
		$props();
</script>

<div
	class="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] 2xl:grid-cols-[minmax(0,1fr)_24rem]"
>
	<div class="grid min-w-0 gap-6">{@render children()}</div>
	{@render side()}
</div>

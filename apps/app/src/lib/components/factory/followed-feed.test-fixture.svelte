<script lang="ts">
	import FollowedFeed from './followed-feed.svelte';

	let { lines, opened = false }: { lines: number; opened?: boolean } =
		$props();
</script>

<!-- Inline styles: component tests load no stylesheet. -->
<div style="height: 12rem; display: flex; flex-direction: column">
	<FollowedFeed count={lines}>
		{#each { length: lines }, index (index)}
			<p style="height: 2.5rem; margin: 0">Line {index + 1}</p>
		{/each}
		{#if opened}
			<p style="height: 10rem; margin: 0">A fold the person opened</p>
		{/if}
	</FollowedFeed>
</div>

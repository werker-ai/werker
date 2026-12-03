<script lang="ts">
	import { Kbd } from '@werkerai/ui/kbd';
	import { is_apple, shortcut_label } from '@werkerai/ui/shortcut';
	import { onMount } from 'svelte';

	let { class: class_name = '' }: { class?: string } = $props();

	// The docs are prerendered; only the browser knows its platform.
	let apple = $state<boolean | null>(null);

	onMount(() => {
		apple = is_apple(navigator.userAgent);
	});
</script>

<Kbd class={[class_name, apple === null && 'invisible']}>
	{shortcut_label(apple ?? false)('K')}
</Kbd>

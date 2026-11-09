<script lang="ts">
	import { Button } from '#lib/components/ui/button/index.js';
	import { runs_copy } from '#lib/messaging.js';
	import CheckIcon from '@lucide/svelte/icons/check';
	import CopyIcon from '@lucide/svelte/icons/copy';
	import { onDestroy } from 'svelte';

	let {
		value,
		label = runs_copy.copy,
	}: { value: string; label?: string } = $props();

	let copied = $state(false);
	let timer: ReturnType<typeof setTimeout> | undefined;

	async function copy() {
		await navigator.clipboard.writeText(value);
		copied = true;
		clearTimeout(timer);
		timer = setTimeout(() => (copied = false), 1500);
	}

	onDestroy(() => clearTimeout(timer));
</script>

<Button
	variant="ghost"
	size="icon-sm"
	aria-label={copied ? runs_copy.copied : label}
	onclick={copy}
>
	{#if copied}<CheckIcon />{:else}<CopyIcon />{/if}
</Button>

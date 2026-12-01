<script lang="ts">
	import { submit_on_shortcut } from '#lib/submit-shortcut.js';
	import { ModeWatcher } from 'mode-watcher';
	import type { Snippet } from 'svelte';
	import './layout.css';

	let { children }: { children: Snippet } = $props();
</script>

<svelte:window onkeydown={submit_on_shortcut} />

<ModeWatcher />
{@render children()}

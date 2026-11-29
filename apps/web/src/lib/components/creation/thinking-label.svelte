<script lang="ts">
	import { clock } from '#lib/clock.svelte.js';
	import { format_duration, parse_time } from '#lib/duration.js';
	import { creation_copy } from '#lib/messaging.js';

	/**
	 * That the model is thinking, and for how long: what it thinks is
	 * never shown. `since` is when the thinking began.
	 */
	let { since }: { since: string } = $props();

	const elapsed = $derived(
		format_duration(clock.now - parse_time(since)),
	);
</script>

{creation_copy.thinking_for(elapsed)}

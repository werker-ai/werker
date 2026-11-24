<script lang="ts">
	import { Button } from '#lib/components/ui/button/index.js';
	import { RunStream } from './run-stream.svelte.js';

	let {
		run,
		on_trace,
	}: {
		run: { id: string; is_generating: boolean };
		on_trace: () => void;
	} = $props();

	const stream = new RunStream(
		() => run,
		() => on_trace(),
	);
</script>

<div {@attach stream.follow}>
	<p>{stream.events.map((event) => event.text).join(', ')}</p>
	<p>Status: {stream.live?.status ?? 'not sent'}</p>
	<Button onclick={() => stream.restart()}>Answered</Button>
</div>

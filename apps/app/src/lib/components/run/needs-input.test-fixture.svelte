<script lang="ts">
	import NeedsInput from './needs-input.svelte';

	let { onanswered }: { onanswered: (id: string) => void } = $props();
</script>

<NeedsInput
	run_id="run-a"
	needs="First question"
	resumes={0}
	onanswered={() => onanswered('a')}
/>
<NeedsInput
	run_id="run-b"
	needs="Second question"
	resumes={2}
	onanswered={() => onanswered('b')}
/>

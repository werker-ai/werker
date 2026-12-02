<script lang="ts">
	import RunVerdicts from '#lib/components/scores/run-verdicts.svelte';
	import { get_run_scores } from '#lib/remote/scores.remote.js';

	// Mounted once the run has stopped: a run is put up for scoring
	// only after its result is stored.
	let { run_id }: { run_id: string } = $props();

	const scores = $derived(await get_run_scores(run_id));
</script>

<RunVerdicts {scores} />

<script lang="ts">
	import {
		get_planning_model,
		set_planning_model,
	} from '#lib/remote/admin.remote.js';
	import ModelPicker from '#lib/components/model-picker.svelte';
	import { failure_message } from '#lib/failure-message.js';
	import { admin_copy } from '#lib/messaging.js';
	import { get_run_models } from '#lib/remote/runs.remote.js';

	/**
	 * The workspace's planning model: the model that decides what described
	 * work needs and writes it. Without one, the model picked for the
	 * work plans it too.
	 */
	const [models, planning] = $derived(
		await Promise.all([get_run_models(), get_planning_model()]),
	);

	let problem = $state<string | null>(null);

	async function choose(model_id: string | null) {
		problem = null;

		try {
			await set_planning_model(model_id);
		} catch (error) {
			problem = failure_message(error);
		}
	}
</script>

<!-- One settings row: what it is on the left, the choice on the right. -->
<section
	class="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-xl border px-4 py-3"
	aria-labelledby="planning-model"
>
	<div class="grid min-w-0 flex-1 basis-80 gap-0.5">
		<h2 id="planning-model" class="text-sm font-medium">
			{admin_copy.planning_model}
		</h2>
		<p class="text-sm text-muted-foreground">
			{admin_copy.planning_model_description}
		</p>
		{#if problem}
			<p class="text-sm text-destructive" role="alert">{problem}</p>
		{/if}
	</div>
	<ModelPicker
		{models}
		value={planning ?? ''}
		variant="outline"
		align="end"
		none={admin_copy.planning_model_none}
		onselect={(id) => choose(id || null)}
	/>
</section>

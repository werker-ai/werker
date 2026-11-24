<script lang="ts">
	import {
		get_planning_model,
		set_planning_model,
	} from '#lib/admin.remote.js';
	import ModelPicker from '#lib/components/model-picker.svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import { failure_message } from '#lib/failure-message.js';
	import { admin_copy } from '#lib/messaging.js';
	import { get_run_models } from '#lib/runs.remote.js';

	/**
	 * The tenant's planning model: the model that decides what described
	 * work needs and writes it. Without one, the model picked for the
	 * work plans it too.
	 */
	const [models, planning] = $derived(
		await Promise.all([get_run_models(), get_planning_model()]),
	);

	const planner = $derived(
		models.find((model) => model.id === planning),
	);

	let busy = $state(false);
	let problem = $state<string | null>(null);

	async function choose(model_id: string | null) {
		busy = true;
		problem = null;

		try {
			await set_planning_model(model_id);
		} catch (error) {
			problem = failure_message(error);
		} finally {
			busy = false;
		}
	}
</script>

<section
	class="grid gap-3 rounded-xl border p-4"
	aria-labelledby="planning-model"
>
	<div class="grid gap-1">
		<h2 id="planning-model" class="text-sm font-medium">
			{admin_copy.planning_model}
		</h2>
		<p class="max-w-prose text-sm text-muted-foreground">
			{admin_copy.planning_model_description}
		</p>
	</div>
	<!-- What plans now, in words: the picker alone cannot say "none". -->
	<p class="text-sm font-medium" aria-live="polite">
		{planning
			? admin_copy.planning_model_set(planner?.label ?? planning)
			: admin_copy.planning_model_unset}
	</p>
	<div class="flex flex-wrap items-center gap-2">
		<ModelPicker
			{models}
			value={planning ?? ''}
			variant="outline"
			placeholder={admin_copy.planning_model_choose}
			onselect={(id) => choose(id)}
		/>
		{#if planning}
			<Button
				variant="ghost"
				size="sm"
				disabled={busy}
				onclick={() => choose(null)}
			>
				{admin_copy.planning_model_clear}
			</Button>
		{/if}
	</div>
	{#if problem}
		<p class="text-sm text-destructive" role="alert">{problem}</p>
	{/if}
</section>

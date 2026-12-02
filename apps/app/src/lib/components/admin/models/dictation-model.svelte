<script lang="ts">
	import ModelPicker from '#lib/components/model-picker.svelte';
	import {
		get_dictation_setting,
		set_dictation_model,
	} from '#lib/remote/dictation.remote.js';
	import { failure_message } from '#lib/failure-message.js';
	import { admin_copy } from '#lib/messaging.js';

	/**
	 * The workspace's dictation model: the live speech-to-text model behind
	 * the microphone button on New. Without one, there is no button.
	 */
	const setting = $derived(await get_dictation_setting());

	let problem = $state<string | null>(null);

	async function choose(model_id: string | null) {
		problem = null;

		try {
			await set_dictation_model(model_id);
		} catch (error) {
			problem = failure_message(error);
		}
	}
</script>

<!-- One settings row: what it is on the left, the choice on the right. -->
<section
	class="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-xl border px-4 py-3"
	aria-labelledby="dictation-model"
>
	<div class="grid min-w-0 flex-1 basis-80 gap-0.5">
		<h2 id="dictation-model" class="text-sm font-medium">
			{admin_copy.dictation_model}
		</h2>
		<p class="text-sm text-muted-foreground">
			{admin_copy.dictation_model_description}
		</p>
		{#if setting.models.length === 0}
			<p class="text-sm text-muted-foreground">
				{admin_copy.dictation_model_unavailable}
			</p>
		{/if}
		{#if problem}
			<p class="text-sm text-destructive" role="alert">{problem}</p>
		{/if}
	</div>
	<ModelPicker
		models={setting.models}
		value={setting.chosen ?? ''}
		variant="outline"
		align="end"
		none={admin_copy.dictation_model_none}
		onselect={(id) => choose(id || null)}
	/>
</section>

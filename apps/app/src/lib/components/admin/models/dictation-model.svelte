<script lang="ts">
	import ModelPicker from '#lib/components/model-picker.svelte';
	import SettingRow from '#lib/components/page/setting-row.svelte';
	import { failure_message } from '#lib/failure-message.js';
	import { admin_copy } from '#lib/messaging.js';
	import {
		get_dictation_setting,
		set_dictation_model,
	} from '#lib/remote/dictation.remote.js';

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

<SettingRow
	id="dictation-model"
	title={admin_copy.dictation_model}
	description={admin_copy.dictation_model_description}
>
	{#snippet control()}
		<ModelPicker
			models={setting.models}
			value={setting.chosen ?? ''}
			variant="outline"
			align="end"
			none={admin_copy.dictation_model_none}
			onselect={(id) => choose(id || null)}
		/>
	{/snippet}
	{#if setting.models.length === 0}
		<p class="text-sm text-muted-foreground">
			{admin_copy.dictation_model_unavailable}
		</p>
	{/if}
	{#if problem}
		<p class="text-sm text-destructive" role="alert">{problem}</p>
	{/if}
</SettingRow>

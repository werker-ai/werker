<script lang="ts">
	import ModelPicker from '#lib/components/model-picker.svelte';
	import SettingRow from '#lib/components/page/setting-row.svelte';
	import { failure_message } from '#lib/failure-message.js';
	import { admin_copy } from '#lib/messaging.js';
	import {
		get_planning_model,
		set_planning_model,
	} from '#lib/remote/admin.remote.js';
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

<SettingRow
	id="planning-model"
	title={admin_copy.planning_model}
	description={admin_copy.planning_model_description}
>
	{#snippet control()}
		<ModelPicker
			{models}
			value={planning ?? ''}
			variant="outline"
			align="end"
			none={admin_copy.planning_model_none}
			onselect={(id) => choose(id || null)}
		/>
	{/snippet}
	{#if problem}
		<p class="text-sm text-destructive" role="alert">{problem}</p>
	{/if}
</SettingRow>

<script lang="ts">
	import {
		get_classifier_choice,
		set_classifier,
	} from '#lib/remote/admin.remote.js';
	import ModelPicker from '#lib/components/model-picker.svelte';
	import { failure_message } from '#lib/failure-message.js';
	import { admin_copy } from '#lib/messaging.js';

	/**
	 * The workspace's decision model: the classifier that serves
	 * classify@1, chosen among those its connections offer.
	 */
	const choice = $derived(await get_classifier_choice());

	// One ID per connection and model, as the picker takes one ID.
	const key = (pick: { connection_id: string; model_id: string }) =>
		`${pick.connection_id} ${pick.model_id}`;

	const models = $derived(
		choice.choices.map((model) => ({
			id: key({
				connection_id: model.connection_id,
				model_id: model.id,
			}),
			label: admin_copy.classifier_label(
				model.name,
				model.input_price,
			),
			adapter: model.adapter,
			pick: {
				connection_id: model.connection_id,
				model_id: model.id,
			},
		})),
	);

	let problem = $state<string | null>(null);

	async function choose(id: string) {
		const model = models.find((each) => each.id === id);

		if (!model) return;

		problem = null;

		try {
			await set_classifier(model.pick);
		} catch (error) {
			problem = failure_message(error);
		}
	}
</script>

<!-- One settings row: what it is on the left, the choice on the right. -->
<section
	class="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-xl border px-4 py-3"
	aria-labelledby="classifier-model"
>
	<div class="grid min-w-0 flex-1 basis-80 gap-0.5">
		<h2 id="classifier-model" class="text-sm font-medium">
			{admin_copy.classifier_model}
		</h2>
		<p class="text-sm text-muted-foreground">
			{admin_copy.classifier_model_description}
		</p>
		{#if problem}
			<p class="text-sm text-destructive" role="alert">{problem}</p>
		{/if}
	</div>
	<ModelPicker
		{models}
		value={choice.current ? key(choice.current) : ''}
		variant="outline"
		align="end"
		placeholder={admin_copy.classifier_model_none}
		onselect={choose}
	/>
</section>

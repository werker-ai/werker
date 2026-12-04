<script lang="ts">
	import ClassifierModel from '#lib/components/admin/models/classifier-model.svelte';
	import DictationModel from '#lib/components/admin/models/dictation-model.svelte';
	import ModelsPanel from '#lib/components/admin/models/panel.svelte';
	import PlanningModel from '#lib/components/admin/models/planning-model.svelte';
	import { admin_copy } from '#lib/messaging.js';
	import { get_models } from '#lib/remote/admin.remote.js';
	import * as Card from '@werkerai/ui/card';

	const model_settings = $derived(await get_models());
</script>

<div class="grid gap-4">
	<Card.Root>
		<Card.Header>
			<Card.Title>{admin_copy.model_jobs}</Card.Title>
			<Card.Description>
				{admin_copy.model_jobs_description}
			</Card.Description>
		</Card.Header>
		<Card.Content class="grid divide-y px-0">
			<PlanningModel />
			<DictationModel />
			<ClassifierModel />
		</Card.Content>
	</Card.Root>
	<ModelsPanel settings={model_settings} />
</div>

<script lang="ts">
	import CreateFactory from '#lib/components/factory/create_factory.svelte';
	import { create_factory } from '#lib/factories.remote.js';
	import { get_run_models } from '#lib/runs.remote.js';
	import { get_agents } from '#lib/workflows.remote.js';
	import { goto } from '$app/navigation';

	const [agents, models] = $derived(
		await Promise.all([get_agents(), get_run_models()]),
	);
</script>

<CreateFactory
	agents={agents.map(({ id, name }) => ({ id, name }))}
	models={models.map(({ id, label }) => ({ id, name: label }))}
	create={async (input) => {
		const id = await create_factory(input);
		await goto(`/factories/${id}`);
	}}
/>

<script lang="ts">
	import EditMember from '#lib/components/factory/edit_member.svelte';
	import {
		get_factory,
		update_factory_member,
	} from '#lib/factories.remote.js';
	import { get_run_models } from '#lib/runs.remote.js';
	import type { FactoryMember } from '@werkerai/domain';

	let {
		factory_id,
		member,
		done,
	}: { factory_id: string; member: FactoryMember; done: () => void } =
		$props();

	const models = $derived(await get_run_models());
</script>

<EditMember
	{member}
	models={models.map(({ id, label }) => ({ id, name: label }))}
	cancel={done}
	save={async (input) => {
		await update_factory_member({
			factory_id,
			member_id: member.id,
			...input,
		});
		await get_factory(factory_id).refresh();
		done();
	}}
/>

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

<div class="rounded-lg border bg-muted/30 p-3">
	<EditMember
		{member}
		{models}
		cancel={done}
		save={async ({ name, instructions, ...input }) => {
			await update_factory_member({
				factory_id,
				member_id: member.id,
				agent: { name, instructions },
				...input,
			});
			await get_factory(factory_id).refresh();
			done();
		}}
	/>
</div>

<script lang="ts">
	import MemberEditor from '#lib/components/starter/member-editor.svelte';
	import {
		get_builtin_room_settings,
		get_factory,
		update_factory_member,
	} from '#lib/factories.remote.js';
	import {
		as_member_tools,
		member_tools,
	} from '#lib/factory/team.js';
	import {
		get_capabilities,
		get_run_models,
	} from '#lib/runs.remote.js';
	import type { FactoryMember } from '@werkerai/domain';

	let {
		factory_id,
		member,
		prompt,
		done,
	}: {
		factory_id: string;
		member: FactoryMember;
		/** The factory's own conversation prompt; null uses the built-in. */
		prompt: string | null;
		done: () => void;
	} = $props();

	const [models, capabilities, builtin] = $derived(
		await Promise.all([
			get_run_models(),
			get_capabilities(),
			get_builtin_room_settings(),
		]),
	);
</script>

<div class="rounded-lg border bg-muted/30 p-3">
	<MemberEditor
		member={{
			name: member.name,
			instructions: member.instructions,
			responsibilities: member.responsibilities,
			model_id: member.model_id,
			allowed_tools: member.allowed_tools,
		}}
		{models}
		tools={member_tools(capabilities)}
		prompt={prompt?.trim() ? prompt : builtin.conversation_prompt}
		cancel={done}
		save={async ({ name, instructions, allowed_tools, ...input }) => {
			await update_factory_member({
				factory_id,
				member_id: member.id,
				agent: { name, instructions },
				allowed_tools: as_member_tools(allowed_tools),
				...input,
			});
			await get_factory(factory_id).refresh();
			done();
		}}
	/>
</div>

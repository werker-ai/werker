<!-- The project a saved agent, workflow or factory keeps its files in. -->
<script lang="ts">
	import ProjectBrowser from '#lib/components/project/project-browser.svelte';
	import { item_copy } from '#lib/messaging.js';
	import { project_of } from '#lib/project/owned.js';
	import { get_projects } from '#lib/remote/projects.remote.js';
	import type { ProjectOwner } from '@werkerai/domain';
	import * as Empty from '@werkerai/ui/empty';

	let { owner }: { owner: Pick<ProjectOwner, 'kind' | 'id'> } =
		$props();

	const projects = $derived(await get_projects());

	const project = $derived(project_of(projects, owner));
</script>

{#if project}
	{#key project.id}
		<ProjectBrowser project_id={project.id} />
	{/key}
{:else}
	<Empty.Root class="border border-dashed py-10">
		<Empty.Header>
			<Empty.Description>{item_copy.no_files}</Empty.Description>
		</Empty.Header>
	</Empty.Root>
{/if}

<!-- Beside an item's overview: what it does, its latest runs, its files. -->
<script lang="ts">
	import { item_copy, shaping_copy } from '#lib/messaging.js';
	import { project_of } from '#lib/project/owned.js';
	import { get_projects } from '#lib/remote/projects.remote.js';
	import { format_bytes } from '#lib/run/files.js';
	import type { ProjectOwner, RunSummary } from '@werkerai/domain';
	import Runs from './runs.svelte';

	let {
		owner,
		about,
		done = [],
		runs,
	}: {
		owner: Pick<ProjectOwner, 'kind' | 'id'>;
		/** What it does, in a sentence or two. */
		about: string;
		/** What done means, as agreed when it was made; shown instead. */
		done?: readonly string[];
		runs: readonly RunSummary[];
	} = $props();

	const projects = $derived(await get_projects());

	const project = $derived(project_of(projects, owner));
</script>

<aside class="grid min-w-0 content-start gap-6">
	<section class="grid gap-2 text-sm">
		<h2 class="font-medium">
			{done.length ? shaping_copy.done : item_copy.what_it_does}
		</h2>
		{#if done.length}
			<ul
				class="grid list-disc gap-1 ps-4 wrap-anywhere text-muted-foreground"
			>
				{#each done.slice(0, 4) as line, index (index)}
					<li>{line}</li>
				{/each}
			</ul>
		{:else}
			<p class="line-clamp-6 wrap-anywhere text-muted-foreground">
				{about}
			</p>
		{/if}
		<a class="w-fit text-primary hover:underline" href="?tab=setup">
			{item_copy.view_setup}
		</a>
	</section>
	<section class="grid gap-2 text-sm">
		<h2 class="font-medium">{item_copy.recent_runs}</h2>
		<Runs {runs} limit={5} />
		{#if runs.length > 5}
			<a class="w-fit text-primary hover:underline" href="?tab=runs">
				{item_copy.all_runs}
			</a>
		{/if}
	</section>
	{#if project?.head}
		<section class="grid gap-2 text-sm">
			<h2 class="font-medium">{item_copy.latest_files}</h2>
			<a
				class="flex justify-between gap-3 rounded-lg border bg-card px-4 py-3 hover:bg-accent"
				href="?tab=files"
			>
				<span>{item_copy.file_count(project.file_count)}</span>
				<span class="text-muted-foreground tabular-nums">
					{format_bytes(project.size)}
				</span>
			</a>
		</section>
	{/if}
</aside>

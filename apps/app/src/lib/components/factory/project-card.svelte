<!-- A factory's project: its newest version, what that changed, Browse files and Run it (the project preview). -->
<script lang="ts">
	import Hint from '#lib/components/hint.svelte';
	import ProjectPreview from '#lib/components/project/project-preview.svelte';
	import { readable_first } from '#lib/factory/files.js';
	import { at_time } from '#lib/factory/status.js';
	import { failure_message } from '#lib/failure-message.js';
	import {
		factory_page_copy as copy,
		preview_copy,
	} from '#lib/messaging.js';
	import { slide_open } from '#lib/motion.js';
	import {
		get_factory_project,
		start_project_preview,
	} from '#lib/remote/projects.remote.js';
	import FolderOpenIcon from '@lucide/svelte/icons/folder-open';
	import PlayIcon from '@lucide/svelte/icons/play';
	import type { FactoryStatus } from '@werkerai/domain';
	import { Button } from '@werkerai/ui/button';

	let {
		project,
		can_run,
		limit = 4,
		compact = false,
	}: {
		/** The factory's project as its status names it. */
		project: NonNullable<FactoryStatus['project']>;
		/** Whether the viewer's role may start a preview. */
		can_run: boolean;
		/** How many changed files to list. */
		limit?: number;
		/** In a room's side panel: no heading of its own. */
		compact?: boolean;
	} = $props();

	// Read again when a run saves a new version.
	const detail = $derived(
		await get_factory_project({ id: project.id, head: project.head }),
	);

	const listed = $derived(
		readable_first(detail?.changed ?? []).slice(0, limit),
	);

	const hidden = $derived(
		(detail?.changed.length ?? 0) - listed.length,
	);

	let running = $state(false);
	let failure = $state<string | null>(null);

	async function run() {
		running = true;
		failure = null;

		try {
			await start_project_preview({ id: project.id });
		} catch (cause) {
			failure = failure_message(cause);
		}
	}
</script>

<section
	aria-label={copy.project}
	class={[
		'grid min-w-0 gap-2.5 text-sm',
		!compact && 'rounded-xl border bg-card p-4',
	]}
>
	<div class="flex items-center justify-between gap-2">
		<h2 class="text-xs font-semibold text-muted-foreground">
			{copy.project}
		</h2>
		<span class="text-xs text-muted-foreground tabular-nums">
			{detail?.latest
				? copy.version(
						detail.versions,
						at_time(detail.latest.created_at),
					)
				: copy.nothing_saved}
		</span>
	</div>
	{#if !compact}
		<p class="truncate font-medium">{project.name}</p>
	{/if}
	{#if listed.length}
		<div class="grid gap-1">
			<p class="text-xs text-muted-foreground">
				{copy.changed_in_latest}
			</p>
			<ul class="grid gap-0.5 font-mono text-xs">
				{#each listed as file (file.path)}
					<li class="flex min-w-0 justify-between gap-2">
						<Hint text={file.path} class="min-w-0 truncate">
							{file.path}
						</Hint>
						<span class="shrink-0 text-muted-foreground">
							{copy.change[file.change]}
						</span>
					</li>
				{/each}
				{#if hidden > 0}
					<li class="text-muted-foreground">
						{copy.more_files(hidden)}
					</li>
				{/if}
			</ul>
		</div>
	{/if}
	{#if detail}
		<p class="text-xs text-muted-foreground">
			{copy.file_count(detail.project.file_count)}
		</p>
	{/if}
	<div class="flex flex-wrap gap-2">
		<Button
			variant="outline"
			size="sm"
			href={`/projects?project=${encodeURIComponent(project.id)}`}
		>
			<FolderOpenIcon />{compact ? copy.browse_short : copy.browse}
		</Button>
		{#if project.head && !running}
			<Button size="sm" disabled={!can_run} onclick={run}>
				<PlayIcon />{preview_copy.start}
			</Button>
		{/if}
	</div>
	{#if project.head && !running && !can_run}
		<p class="text-xs text-muted-foreground" transition:slide_open>
			{preview_copy.not_allowed}
		</p>
	{/if}
	{#if failure}
		<p role="alert" class="text-sm text-destructive">{failure}</p>
	{/if}
	{#if running}
		<div transition:slide_open>
			<ProjectPreview project_id={project.id} version={undefined} />
		</div>
	{/if}
</section>

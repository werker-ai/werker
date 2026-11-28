<script lang="ts">
	import Hint from '#lib/components/hint.svelte';
	import RunCode from '#lib/components/run/run-code.svelte';
	import { parse_time } from '#lib/duration.js';
	import { projects_copy } from '#lib/messaging.js';
	import {
		file_language,
		image_type,
		project_tree,
	} from '#lib/project/tree.js';
	import {
		get_project,
		get_project_file,
	} from '#lib/projects.remote.js';
	import { format_bytes } from '#lib/run/files.js';
	import ArrowUpRightIcon from '@lucide/svelte/icons/arrow-up-right';
	import DownloadIcon from '@lucide/svelte/icons/download';
	import { Button } from '@werkerai/ui/button';
	import ProjectFolder from './project-folder.svelte';
	import ProjectPreview from './project-preview.svelte';

	let { project_id }: { project_id: string } = $props();

	const id = $props.id();

	/** The version being browsed; undefined is the newest. */
	let version = $state<string>();
	let selected = $state<string | null>(null);

	const detail = $derived(
		await get_project({ id: project_id, version }),
	);

	const tree = $derived(project_tree(detail.files));

	const save = $derived(
		detail.saves.find((entry) => entry.commit_id === detail.version),
	);

	const is_image = $derived(!!selected && !!image_type(selected));

	/** The file itself: shown when it is a picture, else downloaded. */
	const raw = $derived(
		selected
			? `/projects/${project_id}/file?path=${encodeURIComponent(selected)}${version ? `&version=${version}` : ''}`
			: '',
	);

	const file = $derived(
		selected && !is_image
			? await get_project_file({
					id: project_id,
					version,
					path: selected,
				})
			: null,
	);

	const when = (value: string) =>
		new Date(parse_time(value)).toLocaleString(undefined, {
			dateStyle: 'medium',
			timeStyle: 'short',
		});

	const download = $derived(
		`/projects/${project_id}/download${version ? `?version=${version}` : ''}`,
	);
</script>

{#if !detail.version}
	<p class="py-4 text-sm text-muted-foreground">
		{projects_copy.nothing_saved}
	</p>
{:else}
	<div class="flex flex-wrap items-end gap-3 py-4">
		<div class="grid min-w-0 flex-1 gap-1">
			<label
				for={`${id}-version`}
				class="text-xs text-muted-foreground"
			>
				{projects_copy.versions}
			</label>
			<select
				id={`${id}-version`}
				class="h-9 w-full min-w-0 rounded-md border border-input bg-transparent px-2 text-sm focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
				value={detail.version}
				onchange={(event) => {
					const chosen = event.currentTarget.value;

					version =
						chosen === detail.project.head ? undefined : chosen;
					selected = null;
				}}
			>
				{#each detail.saves as entry (entry.id)}
					<option value={entry.commit_id}>
						{when(entry.created_at)} · {entry.summary.slice(0, 80) ||
							entry.commit_id.slice(0, 8)}{entry.commit_id ===
						detail.project.head
							? ` (${projects_copy.newest})`
							: ''}
					</option>
				{/each}
			</select>
		</div>
		{#if save?.run_id}
			<Hint text={projects_copy.saved_by_run}>
				{#snippet child(props)}
					<Button
						{...props}
						variant="outline"
						size="sm"
						href={`/runs/${save.run_id}`}
						aria-label={projects_copy.saved_by_run}
					>
						<ArrowUpRightIcon />
					</Button>
				{/snippet}
			</Hint>
		{/if}
		<Button variant="outline" size="sm" href={download}>
			<DownloadIcon />{projects_copy.download}
		</Button>
	</div>

	<ProjectPreview {project_id} {version} />

	<p class="pt-4 pb-2 text-xs text-muted-foreground tabular-nums">
		{projects_copy.file_count(detail.files.length)} · {format_bytes(
			detail.files.reduce((sum, entry) => sum + entry.size, 0),
		)}
	</p>

	<div
		class="grid min-w-0 gap-4 pb-6 md:grid-cols-[18rem_minmax(0,1fr)]"
	>
		<nav
			aria-label={projects_copy.files}
			class="max-h-[60vh] min-w-0 overflow-y-auto rounded-xl border bg-card p-2"
		>
			{#if detail.files.length}
				<ProjectFolder
					folder={tree}
					{selected}
					onselect={(path) => (selected = path)}
				/>
			{:else}
				<p class="p-2 text-sm text-muted-foreground">
					{projects_copy.no_files}
				</p>
			{/if}
		</nav>
		<section
			class="min-w-0 overflow-hidden rounded-xl border bg-card"
			aria-live="polite"
		>
			{#if !selected}
				<p class="p-4 text-sm text-muted-foreground">
					{projects_copy.choose_file}
				</p>
			{:else}
				<div class="flex items-center gap-2 border-b px-4 py-2">
					<h3
						class="min-w-0 flex-1 font-mono text-xs wrap-anywhere text-muted-foreground"
					>
						{selected}
					</h3>
					<Hint text={projects_copy.download_file}>
						{#snippet child(props)}
							<Button
								{...props}
								variant="ghost"
								size="sm"
								href={`${raw}&download`}
								aria-label={projects_copy.download_file}
							>
								<DownloadIcon />
							</Button>
						{/snippet}
					</Hint>
				</div>
				{#if is_image}
					<img
						src={raw}
						alt={selected}
						class="mx-auto max-h-[70vh] max-w-full p-4"
					/>
				{:else if !file || file.text === null}
					<p class="p-4 text-sm text-muted-foreground">
						{projects_copy.not_shown}
					</p>
				{:else}
					<RunCode
						code={file.text}
						language={file_language(selected)}
					/>
				{/if}
			{/if}
		</section>
	</div>
{/if}

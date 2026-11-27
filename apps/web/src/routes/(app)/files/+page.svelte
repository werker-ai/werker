<script lang="ts">
	import {
		DataTable,
		type Column,
		type RowAction,
	} from '#lib/components/data-table/index.js';
	import PageHeader from '#lib/components/page-header.svelte';
	import ProjectBrowser from '#lib/components/project/project-browser.svelte';
	import { parse_time } from '#lib/duration.js';
	import { product, projects_copy } from '#lib/messaging.js';
	import { get_projects } from '#lib/projects.remote.js';
	import { format_bytes } from '#lib/run/files.js';
	import { watch_runs } from '#lib/runs.remote.js';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import DownloadIcon from '@lucide/svelte/icons/download';
	import ExternalLinkIcon from '@lucide/svelte/icons/external-link';
	import type { Project } from '@werkerai/domain';
	import * as Empty from '@werkerai/ui/empty';
	import * as Sheet from '@werkerai/ui/sheet';
	import { onMount } from 'svelte';

	const projects = $derived(await get_projects());

	// Follows the database through the stream every page already holds:
	// a run that finishes may have saved a project, so the list is read
	// again when the tenant's runs change.
	const feed = watch_runs();

	onMount(() => {
		const changes = feed[Symbol.asyncIterator]();

		void (async () => {
			try {
				// The first value is the runs as they are now, not a change.
				let first = true;

				for (;;) {
					const next = await changes.next();

					if (next.done) return;

					if (!first) void get_projects().refresh();
					first = false;
				}
			} catch {
				// The stream failed for good; the page keeps what it has.
			}
		})();

		return () => void changes.return?.(undefined);
	});

	// The project whose files are open in the drawer: `?project=<id>`,
	// so a row is a link and the drawer can be linked to.
	const open_project = $derived(
		projects.find(
			(project) =>
				project.id === page.url.searchParams.get('project'),
		),
	);

	const owner_text = (project: Project) =>
		project.owner
			? `${projects_copy.owner_kind[project.owner.kind]}: ${project.owner.name}`
			: projects_copy.no_owner;

	const project_columns: Column<Project>[] = [
		{
			key: 'name',
			label: projects_copy.name,
			text: (project) => project.name,
			sort: (project) => project.name.toLowerCase(),
			cell_class: 'max-w-64 truncate font-medium',
		},
		{
			key: 'owner',
			label: projects_copy.owner,
			text: owner_text,
			sort: (project) => owner_text(project).toLowerCase(),
			filter: (project) =>
				project.owner
					? projects_copy.owner_kind[project.owner.kind]
					: projects_copy.no_owner,
			class: 'hidden sm:table-cell',
			cell_class: 'max-w-64 truncate text-muted-foreground',
		},
		{
			key: 'files',
			label: projects_copy.files,
			text: (project) => String(project.file_count),
			sort: (project) => project.file_count,
			class: 'hidden text-end md:table-cell',
			cell_class: 'tabular-nums',
		},
		{
			key: 'size',
			label: projects_copy.size,
			text: (project) => format_bytes(project.size),
			sort: (project) => project.size,
			class: 'text-end',
			cell_class: 'tabular-nums',
		},
		{
			key: 'saved',
			label: projects_copy.saved,
			text: (project) => date_time(project.updated_at),
			sort: (project) => parse_time(project.updated_at),
			class: 'hidden text-end sm:table-cell',
			cell_class: 'text-muted-foreground',
		},
	];

	const project_actions = (project: Project): RowAction[] => [
		{
			label: projects_copy.open,
			icon: ExternalLinkIcon,
			run: () => goto(`/files?project=${project.id}`),
		},
		{
			label: projects_copy.download,
			icon: DownloadIcon,
			run: () => {
				window.open(
					`/files/projects/${project.id}/download`,
					'_self',
				);
			},
		},
	];

	const date_time = (value: string) =>
		new Date(parse_time(value)).toLocaleString(undefined, {
			dateStyle: 'medium',
			timeStyle: 'short',
		});
</script>

<svelte:head>
	<title>{projects_copy.title} | {product.name}</title>
</svelte:head>

<div class="flex flex-col gap-6 p-4 md:p-6">
	<PageHeader
		title={projects_copy.title}
		description={projects_copy.description}
	/>

	<section aria-label={projects_copy.title}>
		<div class="overflow-hidden rounded-xl border bg-card">
			<DataTable
				rows={projects}
				columns={project_columns}
				key={(project) => project.id}
				label={projects_copy.table_label}
				noun={projects_copy.search_noun}
				href={(project) => `/files?project=${project.id}`}
				row_actions={project_actions}
			>
				{#snippet empty()}
					<Empty.Root>
						<Empty.Header>
							<Empty.Description>
								{projects_copy.empty}
							</Empty.Description>
						</Empty.Header>
					</Empty.Root>
				{/snippet}
			</DataTable>
		</div>
	</section>

	<Sheet.Root
		open={!!open_project}
		onOpenChange={(open) => {
			if (!open) void goto('/files');
		}}
	>
		<Sheet.Content class="w-full gap-0 sm:max-w-[min(72rem,85vw)]">
			<Sheet.Header class="border-b pe-12">
				<Sheet.Title>{open_project?.name}</Sheet.Title>
				<Sheet.Description>
					{open_project ? owner_text(open_project) : ''}
				</Sheet.Description>
			</Sheet.Header>
			<div class="min-h-0 flex-1 overflow-y-auto px-4">
				{#if open_project}
					{#key open_project.id}
						<svelte:boundary>
							<ProjectBrowser project_id={open_project.id} />
							{#snippet pending()}
								<p
									role="status"
									class="py-4 text-sm text-muted-foreground"
								>
									{projects_copy.loading}
								</p>
							{/snippet}
							{#snippet failed()}
								<p
									role="status"
									class="py-4 text-sm text-muted-foreground"
								>
									{projects_copy.failed}
								</p>
							{/snippet}
						</svelte:boundary>
					{/key}
				{/if}
			</div>
		</Sheet.Content>
	</Sheet.Root>
</div>

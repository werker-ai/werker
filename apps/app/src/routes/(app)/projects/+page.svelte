<script lang="ts">
	import {
		DataTable,
		type Column,
		type RowAction,
	} from '#lib/components/data-table/index.js';
	import PageHeader from '#lib/components/page/header.svelte';
	import ProjectBrowser from '#lib/components/project/project-browser.svelte';
	import { parse_time } from '#lib/duration.js';
	import { failure_message } from '#lib/failure-message.js';
	import { product, projects_copy } from '#lib/messaging.js';
	import { date_and_time } from '#lib/observability/format.js';
	import {
		delete_project,
		get_projects,
	} from '#lib/remote/projects.remote.js';
	import { format_bytes } from '#lib/run/files.js';
	import { follow_runs } from '#lib/run/follow-runs.js';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import DownloadIcon from '@lucide/svelte/icons/download';
	import ExternalLinkIcon from '@lucide/svelte/icons/external-link';
	import TrashIcon from '@lucide/svelte/icons/trash-2';
	import type { Project } from '@werkerai/domain';
	import * as Empty from '@werkerai/ui/empty';
	import * as Sheet from '@werkerai/ui/sheet';
	import { onMount } from 'svelte';
	import { toast } from 'svelte-sonner';

	const projects = $derived(await get_projects());

	// A run that finishes may have saved a project, so the list is read
	// again when the workspace's runs change.
	onMount(() => follow_runs(() => void get_projects().refresh()));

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
			text: (project) => date_and_time(project.updated_at),
			sort: (project) => parse_time(project.updated_at),
			class: 'hidden text-end sm:table-cell',
			cell_class: 'text-muted-foreground',
		},
	];

	// The operation says why when it refuses: a run is working in the
	// project, or a preview of it is running.
	async function remove_project(project: Project) {
		try {
			await delete_project(project.id);
			toast.success(projects_copy.deleted(project.name));

			if (open_project?.id === project.id) await goto('/projects');
		} catch (failure) {
			toast.error(failure_message(failure));
		}
	}

	const project_actions = (project: Project): RowAction[] => [
		{
			label: projects_copy.open,
			icon: ExternalLinkIcon,
			run: () => goto(`/projects?project=${project.id}`),
		},
		{
			label: projects_copy.download,
			icon: DownloadIcon,
			run: () => {
				window.open(`/projects/${project.id}/download`, '_self');
			},
		},
		...(page.data.run_permissions.delete_project
			? [
					{
						label: projects_copy.delete,
						icon: TrashIcon,
						destructive: true,
						confirm: {
							title: projects_copy.delete,
							description: projects_copy.delete_description(
								project.name,
							),
							action: projects_copy.delete,
						},
						run: () => remove_project(project),
					},
				]
			: []),
	];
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
				href={(project) => `/projects?project=${project.id}`}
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
			if (!open) void goto('/projects');
		}}
	>
		<Sheet.Content class="w-full gap-0 sm:max-w-[min(72rem,85vw)]">
			<Sheet.Header class="border-b pe-12">
				<Sheet.Title>{open_project?.name}</Sheet.Title>
				<Sheet.Description>
					{open_project ? owner_text(open_project) : ''}
				</Sheet.Description>
			</Sheet.Header>
			<div class="flex min-h-0 flex-1 flex-col overflow-y-auto px-4">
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

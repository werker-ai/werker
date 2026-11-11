<script lang="ts">
	import {
		DataTable,
		type Column,
		type RowAction,
	} from '#lib/components/data-table/index.js';
	import LiveIndicator from '#lib/components/live-indicator.svelte';
	import PageHeader from '#lib/components/page-header.svelte';
	import RunStatusBadge from '#lib/components/run-status-badge.svelte';
	import RunDuration from '#lib/components/run/run-duration.svelte';
	import RunProgress from '#lib/components/run/run-progress.svelte';
	import * as Alert from '#lib/components/ui/alert/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Empty from '#lib/components/ui/empty/index.js';
	import { run_elapsed } from '#lib/duration.js';
	import { app_copy, product, runs_copy } from '#lib/messaging.js';
	import {
		can_rerun_run,
		can_stop_run,
		run_edit_href,
		run_kind_label,
	} from '#lib/run-actions.js';
	import {
		cancel_run,
		rerun_run,
		watch_runs,
	} from '#lib/runs.remote.js';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import PlusIcon from '@lucide/svelte/icons/plus';
	import type { RunSummary } from '@werkerai/domain';

	// Follows the database: rows change as runs are queued, progress
	// and finish, without reloading.
	const feed = watch_runs();
	const data = $derived(await feed);
	let failure = $state('');
	let pending = $state(false);

	async function perform(work: () => Promise<void>) {
		pending = true;
		failure = '';

		try {
			await work();
		} catch (error) {
			failure =
				error instanceof Error ? error.message : String(error);
		} finally {
			pending = false;
		}
	}

	const date_time = (value: string) =>
		new Date(value).toLocaleString(undefined, {
			dateStyle: 'medium',
			timeStyle: 'short',
		});

	const columns: Column<RunSummary>[] = [
		{
			key: 'kind',
			label: runs_copy.kind,
			text: run_kind_label,
			sort: run_kind_label,
			filter: run_kind_label,
			class: 'hidden sm:table-cell',
			cell_class: 'font-medium',
		},
		{
			key: 'instructions',
			label: runs_copy.instructions,
			text: (run) => run.instructions,
			cell_class:
				'max-w-48 truncate text-muted-foreground sm:max-w-md',
		},
		{
			key: 'status',
			label: runs_copy.status,
			sort: (run) => run.status,
			filter: (run) => run.status,
		},
		{
			key: 'duration',
			label: runs_copy.duration,
			sort: (run) => run_elapsed(run, Date.now()),
			class: 'hidden text-end lg:table-cell',
			cell_class: 'text-muted-foreground',
		},
		{
			key: 'attempts',
			label: runs_copy.attempts,
			sort: (run) => run.attempts,
			text: (run) => String(run.attempts),
			class: 'hidden text-end md:table-cell',
			cell_class: 'tabular-nums',
		},
		{
			key: 'queued',
			label: runs_copy.queued,
			sort: (run) => Date.parse(run.queued_at),
			text: (run) => date_time(run.queued_at),
			class: 'hidden text-end sm:table-cell',
			cell_class: 'text-muted-foreground',
		},
	];

	const edit_actions = (run: RunSummary): RowAction[] => {
		const href = run_edit_href(run);

		if (!href) return [];

		return [
			{
				label: run.workflow_id
					? runs_copy.edit_workflow
					: runs_copy.edit_agent,
				run: () => goto(href),
			},
		];
	};

	const row_actions = (run: RunSummary): RowAction[] => [
		{ label: runs_copy.open, run: () => goto(`/runs/${run.id}`) },
		{
			label: runs_copy.open_new_tab,
			run: () => {
				window.open(`/runs/${run.id}`, '_blank', 'noopener');
			},
		},
		...edit_actions(run),
		...(can_rerun_run(run, page.data.run_permissions)
			? [
					{
						label: runs_copy.run_again,
						disabled: pending,
						run: () =>
							perform(async () =>
								goto(`/runs/${await rerun_run(run.id)}`),
							),
					},
				]
			: []),
		...(page.data.run_permissions.stop && can_stop_run(run.status)
			? [
					{
						label: runs_copy.stop,
						destructive: true,
						disabled: pending,
						confirm: {
							title: runs_copy.stop,
							description: runs_copy.stop_description,
							action: runs_copy.stop,
						},
						run: () => perform(() => cancel_run(run.id)),
					},
				]
			: []),
		{
			label: runs_copy.copy_id,
			run: () => navigator.clipboard.writeText(run.id),
		},
	];
</script>

<svelte:head>
	<title>{runs_copy.title} | {product.name}</title>
</svelte:head>

<div class="flex flex-col gap-6 p-4 md:p-6">
	<PageHeader title={runs_copy.title} description={data.tenant_name}>
		{#snippet actions()}
			<LiveIndicator connected={feed.connected} />
		{/snippet}
	</PageHeader>

	{#if failure}
		<Alert.Root variant="destructive">
			<Alert.Description>{failure}</Alert.Description>
		</Alert.Root>
	{/if}

	<div class="overflow-hidden rounded-xl border bg-card">
		<DataTable
			rows={[...data.runs]}
			{columns}
			key={(run) => run.id}
			label={runs_copy.table_label}
			noun={runs_copy.search_noun}
			href={(run) => `/runs/${run.id}`}
			{row_actions}
		>
			{#snippet cell(run, column)}
				{#if column === 'status'}
					<span class="flex flex-wrap items-center gap-2">
						<RunStatusBadge status={run.status} />
						<RunProgress {run} />
					</span>
				{:else if column === 'duration'}
					<RunDuration {run} />
				{/if}
			{/snippet}
			{#snippet actions()}
				<Button size="sm" href="/new">
					<PlusIcon />
					{app_copy.new}
				</Button>
			{/snippet}
			{#snippet empty()}
				<Empty.Root>
					<Empty.Header>
						<Empty.Description>{runs_copy.empty}</Empty.Description>
					</Empty.Header>
				</Empty.Root>
			{/snippet}
		</DataTable>
	</div>
</div>

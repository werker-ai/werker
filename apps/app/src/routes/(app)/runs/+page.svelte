<script lang="ts">
	import {
		DataTable,
		type Column,
		type RowAction,
	} from '#lib/components/data-table/index.js';
	import LiveIndicator from '#lib/components/live-indicator.svelte';
	import PageHeader from '#lib/components/page/header.svelte';
	import RunStatusBadge from '#lib/components/run/run-status-badge.svelte';
	import RunDuration from '#lib/components/run/run-duration.svelte';
	import RunOutcomeBadge from '#lib/components/run/run-outcome-badge.svelte';
	import RunProgress from '#lib/components/run/run-progress.svelte';
	import RunWorkarounds from '#lib/components/run/results/run-workarounds.svelte';
	import { run_elapsed } from '#lib/duration.js';
	import { app_copy, product, runs_copy } from '#lib/messaging.js';
	import { date_and_time } from '#lib/observability/format.js';
	import {
		can_archive_run,
		can_rerun_run,
		can_stop_run,
		run_edit_href,
		run_kind_label,
	} from '#lib/run/actions.js';
	import {
		archive_runs,
		cancel_run,
		get_runs_page,
		rerun_run,
		watch_runs,
	} from '#lib/remote/runs.remote.js';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import ArchiveIcon from '@lucide/svelte/icons/archive';
	import ArrowUpRightIcon from '@lucide/svelte/icons/arrow-up-right';
	import CopyIcon from '@lucide/svelte/icons/copy';
	import ExternalLinkIcon from '@lucide/svelte/icons/external-link';
	import PencilIcon from '@lucide/svelte/icons/pencil';
	import PlusIcon from '@lucide/svelte/icons/plus';
	import RotateCwIcon from '@lucide/svelte/icons/rotate-cw';
	import SquareIcon from '@lucide/svelte/icons/square';
	import {
		first_page,
		run_outcome_labels,
		type ListQuery,
		type RunSummary,
	} from '@werkerai/domain';
	import * as Alert from '@werkerai/ui/alert';
	import { Button } from '@werkerai/ui/button';
	import * as Empty from '@werkerai/ui/empty';
	import { onMount } from 'svelte';

	// One page at a time: the database searches, filters and sorts, so
	// a search finds a run on any page.
	let list = $state<ListQuery>(first_page);
	const runs = $derived(await get_runs_page(list));

	// Follows the database through the stream every page already holds:
	// when the workspace's runs change, the page shown is read again.
	const feed = watch_runs();
	const data = $derived(await feed);

	onMount(() => {
		const changes = feed[Symbol.asyncIterator]();
		void (async () => {
			try {
				// The first value is the list as it is now, not a change.
				let first = true;

				for (;;) {
					const next = await changes.next();

					if (next.done) return;

					if (!first) void get_runs_page(list).refresh();
					first = false;
				}
			} catch {
				// The stream failed for good; the page keeps what it has.
			}
		})();

		return () => void changes.return?.(undefined);
	});

	// The kinds as the database names them (list_runs_page).
	const kind_text = (kind: string) => {
		if (kind === 'planning') return runs_copy.planning;

		if (kind === 'workflow') return runs_copy.workflow;

		return kind === 'agent' ? runs_copy.agent : kind;
	};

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

	const columns: Column<RunSummary>[] = [
		{
			key: 'kind',
			label: runs_copy.kind,
			text: run_kind_label,
			sort: run_kind_label,
			filter: run_kind_label,
			filter_text: kind_text,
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
			key: 'outcome',
			label: runs_copy.outcome,
			sort: (run) => run.outcome ?? '',
			filter: (run) => run.outcome ?? null,
			filter_text: (value) => {
				const label = run_outcome_labels.find(
					(each) => each === value,
				);

				return label ? runs_copy.outcome_label[label] : value;
			},
			class: 'hidden md:table-cell',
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
			text: (run) => date_and_time(run.queued_at),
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
				icon: PencilIcon,
				run: () => goto(href),
			},
		];
	};

	const row_actions = (run: RunSummary): RowAction[] => [
		{
			label: runs_copy.open,
			icon: ArrowUpRightIcon,
			run: () => goto(`/runs/${run.id}`),
		},
		{
			label: runs_copy.open_new_tab,
			icon: ExternalLinkIcon,
			run: () => {
				window.open(`/runs/${run.id}`, '_blank', 'noopener');
			},
		},
		...edit_actions(run),
		...(can_rerun_run(run, page.data.run_permissions)
			? [
					{
						label: runs_copy.run_again,
						icon: RotateCwIcon,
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
						icon: SquareIcon,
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
		...archive_actions([run]),
		{
			label: runs_copy.copy_id,
			icon: CopyIcon,
			run: () => navigator.clipboard.writeText(run.id),
		},
	];

	// Archives the finished runs among those chosen; one still going
	// has to be stopped first.
	const archive_actions = (runs: RunSummary[]): RowAction[] => {
		const finished = runs.filter((run) =>
			can_archive_run(run.status),
		);

		if (!page.data.run_permissions.archive || !finished.length)
			return [];

		return [
			{
				label: runs_copy.archive,
				icon: ArchiveIcon,
				disabled: pending,
				confirm: {
					title: runs_copy.archive,
					description:
						runs.length === 1
							? runs_copy.archive_description
							: runs_copy.archive_many(finished.length),
					action: runs_copy.archive,
				},
				run: () =>
					perform(() => archive_runs(finished.map((run) => run.id))),
			},
		];
	};
</script>

<svelte:head>
	<title>{runs_copy.title} | {product.name}</title>
</svelte:head>

<div class="flex flex-col gap-6 p-4 md:p-6">
	<PageHeader
		title={runs_copy.title}
		description={data.workspace_name}
	>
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
			rows={[...runs.rows]}
			{columns}
			remote={{
				query: list,
				page: runs.page,
				total: runs.total,
				all: runs.all,
				options: runs.options,
				onquery: (next) => (list = next),
			}}
			key={(run) => run.id}
			label={runs_copy.table_label}
			noun={runs_copy.search_noun}
			href={(run) => `/runs/${run.id}`}
			{row_actions}
			row_label={(run) => run.instructions.slice(0, 80)}
			bulk_actions={page.data.run_permissions.archive
				? archive_actions
				: undefined}
		>
			{#snippet cell(run, column)}
				{#if column === 'status'}
					<span class="flex flex-wrap items-center gap-2">
						<RunStatusBadge status={run.status} />
						<RunWorkarounds count={run.worked_around} />
						<RunProgress {run} />
					</span>
				{:else if column === 'outcome'}
					{#if run.outcome}
						<RunOutcomeBadge outcome={run.outcome} />
					{/if}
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

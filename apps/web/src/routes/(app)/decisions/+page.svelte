<script lang="ts">
	import {
		DataTable,
		type Column,
	} from '#lib/components/data-table/index.js';
	import PageHeader from '#lib/components/page-header.svelte';
	import * as Empty from '#lib/components/ui/empty/index.js';
	import { runs_copy } from '#lib/messaging.js';
	import { run_kind_label } from '#lib/run/actions.js';
	import { watch_decisions } from '#lib/runs.remote.js';
	import InboxIcon from '@lucide/svelte/icons/inbox';

	const feed = watch_decisions();

	const rows = $derived(
		(feed.current ?? []).map((run) => ({
			id: run.id,
			question:
				run.questions?.[0]?.question ??
				run.needs ??
				run.request ??
				run.instructions,
			source:
				run.agent_name ?? run.workflow_name ?? run_kind_label(run),
			href: run.is_generating ? `/new/${run.id}` : `/runs/${run.id}`,
			thread:
				run.factory_id && run.thread_id
					? `/factories/${run.factory_id}/threads/${run.thread_id}`
					: null,
		})),
	);

	const columns: Column<(typeof rows)[number]>[] = [
		{
			key: 'question',
			label: runs_copy.decision_needed,
			sort: (row) => row.question,
			cell_class: 'max-w-0 whitespace-normal',
		},
		{
			key: 'source',
			label: runs_copy.decision_source,
			text: (row) => row.source,
			filter: (row) => row.source,
			class: 'hidden w-1/3 sm:table-cell',
			cell_class: 'max-w-0 truncate',
		},
	];
</script>

<svelte:head><title>{runs_copy.decisions}</title></svelte:head>

<div class="flex w-full min-w-0 flex-col gap-6 p-4 md:p-6">
	<PageHeader title={runs_copy.decisions} />
	<p class="text-sm text-muted-foreground" aria-live="polite">
		{feed.current
			? runs_copy.waiting_count(rows.length)
			: runs_copy.decisions_loading}
	</p>
	{#if rows.length}
		<div class="overflow-hidden rounded-xl border bg-card">
			<DataTable
				{rows}
				{columns}
				key={(row) => row.id}
				href={(row) => row.href}
				label={runs_copy.decisions}
				noun={runs_copy.decisions_noun}
			>
				{#snippet cell(row)}
					<a
						href={row.href}
						class="line-clamp-2 font-medium wrap-anywhere underline-offset-4 hover:underline"
					>
						{row.question}
					</a>
					<span
						class="block truncate text-xs text-muted-foreground sm:hidden"
					>
						{row.source}
					</span>
					{#if row.thread}
						<a
							href={row.thread}
							class="text-xs text-muted-foreground underline underline-offset-4"
						>
							{runs_copy.open_thread}
						</a>
					{/if}
				{/snippet}
			</DataTable>
		</div>
	{:else if feed.current}
		<Empty.Root class="border border-dashed">
			<Empty.Header>
				<Empty.Media variant="icon"><InboxIcon /></Empty.Media>
				<Empty.Description>
					{runs_copy.decisions_empty}
				</Empty.Description>
			</Empty.Header>
		</Empty.Root>
	{/if}
</div>

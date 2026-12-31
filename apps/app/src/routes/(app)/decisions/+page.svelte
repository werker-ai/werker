<script lang="ts">
	import {
		DataTable,
		type Column,
		type RowAction,
	} from '#lib/components/data-table/index.js';
	import Hint from '#lib/components/hint.svelte';
	import PageHeader from '#lib/components/page/header.svelte';
	import { runs_copy } from '#lib/messaging.js';
	import { date_time } from '#lib/observability/format.js';
	import { cancel_run } from '#lib/remote/runs.remote.js';
	import { can_stop_run, run_kind_label } from '#lib/run/actions.js';
	import { workspace_activity } from '#lib/run/workspace-activity.js';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import ArrowUpRightIcon from '@lucide/svelte/icons/arrow-up-right';
	import InboxIcon from '@lucide/svelte/icons/inbox';
	import MessagesSquareIcon from '@lucide/svelte/icons/messages-square';
	import SquareIcon from '@lucide/svelte/icons/square';
	import * as Alert from '@werkerai/ui/alert';
	import * as Empty from '@werkerai/ui/empty';

	// Every waiting run, from the tab's one activity stream.
	const rows = $derived(
		($workspace_activity.decisions ?? []).map((run) => ({
			id: run.id,
			status: run.status,
			question:
				run.questions?.[0]?.question ??
				run.needs ??
				run.request ??
				run.instructions,
			request: run.request ?? run.instructions,
			action: run.setup?.length
				? runs_copy.decision_setup
				: runs_copy.decision_answer,
			queued_at: run.queued_at,
			source:
				run.agent_name ?? run.workflow_name ?? run_kind_label(run),
			href: run.is_generating ? `/new/${run.id}` : `/runs/${run.id}`,
			thread:
				run.factory_id && run.thread_id
					? `/factories/${run.factory_id}/threads/${run.thread_id}`
					: null,
		})),
	);

	type Decision = (typeof rows)[number];

	let stopping = $state(false);
	let failure = $state('');

	async function stop(id: string) {
		if (stopping) return;
		stopping = true;
		failure = '';

		try {
			await cancel_run(id);
		} catch (error) {
			failure =
				error instanceof Error ? error.message : String(error);
		} finally {
			stopping = false;
		}
	}

	function row_actions({
		id,
		status,
		href,
		thread,
	}: Decision): RowAction[] {
		const actions: RowAction[] = [
			{
				label: runs_copy.open_decision,
				icon: ArrowUpRightIcon,
				run: () => goto(href),
			},
		];

		if (thread)
			actions.push({
				label: runs_copy.open_thread,
				icon: MessagesSquareIcon,
				run: () => goto(thread),
			});

		if (page.data.run_permissions.stop && can_stop_run(status))
			actions.push({
				label: runs_copy.stop,
				icon: SquareIcon,
				destructive: true,
				disabled: stopping,
				confirm: {
					title: runs_copy.stop,
					description: runs_copy.stop_description,
					action: runs_copy.stop,
				},
				run: () => stop(id),
			});

		return actions;
	}

	const columns: Column<Decision>[] = [
		{
			key: 'question',
			label: runs_copy.decision_needed,
			sort: (row) => row.question,
			cell_class: 'max-w-0 whitespace-normal',
		},
		{
			key: 'request',
			label: runs_copy.decision_request,
			sort: (row) => row.request,
			class: 'hidden lg:table-cell',
			cell_class: 'max-w-0 whitespace-normal text-muted-foreground',
		},
		{
			key: 'action',
			label: runs_copy.decision_action,
			text: (row) => row.action,
			filter: (row) => row.action,
			class: 'hidden w-px sm:table-cell',
		},
		{
			key: 'source',
			label: runs_copy.decision_source,
			text: (row) => row.source,
			filter: (row) => row.source,
			class: 'hidden w-px md:table-cell',
			cell_class: 'max-w-48 truncate',
		},
		{
			key: 'queued_at',
			label: runs_copy.decision_queued,
			text: (row) => date_time(row.queued_at),
			sort: (row) => Date.parse(row.queued_at),
			class: 'hidden w-px text-end lg:table-cell',
			cell_class: 'tabular-nums text-muted-foreground',
		},
	];
</script>

<svelte:head>
	<title>{runs_copy.decisions}</title>
</svelte:head>

<div class="flex w-full min-w-0 flex-col gap-6 p-4 md:p-6">
	<PageHeader title={runs_copy.decisions} />
	<p class="text-sm text-muted-foreground" aria-live="polite">
		{$workspace_activity.decisions
			? runs_copy.waiting_count(rows.length)
			: runs_copy.decisions_loading}
	</p>
	{#if failure}
		<Alert.Root variant="destructive">
			<Alert.Description>{failure}</Alert.Description>
		</Alert.Root>
	{/if}
	{#if rows.length}
		<div class="overflow-hidden rounded-xl border bg-card">
			<DataTable
				{rows}
				{columns}
				{row_actions}
				key={(row) => row.id}
				href={(row) => row.href}
				label={runs_copy.decisions}
				noun={runs_copy.decisions_noun}
			>
				{#snippet cell(row, column)}
					{#if column === 'request'}
						<Hint
							class="line-clamp-2 wrap-anywhere"
							text={row.request}
						>
							{row.request}
						</Hint>
					{:else}
						<a
							href={row.href}
							class="line-clamp-2 font-medium wrap-anywhere underline-offset-4 hover:underline"
						>
							{row.question}
						</a>
						<span
							class="block truncate text-xs text-muted-foreground md:hidden"
						>
							<span class="sm:hidden">{row.action} ·</span>{
								row.source
							}
						</span>
						{#if row.thread}
							<a
								href={row.thread}
								class="text-xs text-muted-foreground underline underline-offset-4"
							>
								{runs_copy.open_thread}
							</a>
						{/if}
					{/if}
				{/snippet}
			</DataTable>
		</div>
	{:else if $workspace_activity.decisions}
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

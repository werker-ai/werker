<script lang="ts">
	import PageHeader from '#lib/components/page-header.svelte';
	import RunStatusBadge from '#lib/components/run-status-badge.svelte';
	import * as Card from '#lib/components/ui/card/index.js';
	import * as Empty from '#lib/components/ui/empty/index.js';
	import * as Table from '#lib/components/ui/table/index.js';
	import {
		dashboard_copy,
		product,
		runs_copy,
	} from '#lib/messaging.js';
	import { get_runs } from '#lib/runs.remote.js';

	const data = $derived(await get_runs());

	const date_time = (value: string) =>
		new Date(value).toLocaleString(undefined, {
			dateStyle: 'medium',
			timeStyle: 'short',
		});
</script>

<svelte:head>
	<title>{runs_copy.title} | {product.name}</title>
</svelte:head>

<div class="flex flex-col gap-6 p-4 md:p-6">
	<PageHeader
		title={runs_copy.title}
		description={data.tenant_name}
	/>

	{#if data.runs.length === 0}
		<Empty.Root class="border border-dashed">
			<Empty.Header>
				<Empty.Description>{runs_copy.empty}</Empty.Description>
			</Empty.Header>
		</Empty.Root>
	{:else}
		<Card.Root class="py-0">
			<Table.Root>
				<Table.Header>
					<Table.Row>
						<Table.Head class="ps-4">
							{dashboard_copy.kind}
						</Table.Head>
						<Table.Head>{dashboard_copy.instructions}</Table.Head>
						<Table.Head>{dashboard_copy.status}</Table.Head>
						<Table.Head class="text-end">
							{runs_copy.attempts}
						</Table.Head>
						<Table.Head class="pe-4 text-end">
							{dashboard_copy.queued}
						</Table.Head>
					</Table.Row>
				</Table.Header>
				<Table.Body>
					{#each data.runs as run (run.id)}
						<Table.Row class="relative">
							<Table.Cell class="ps-4 font-medium">
								<!-- The link covers the row, so the whole row is clickable. -->
								<a
									class="after:absolute after:inset-0 focus-visible:outline-none"
									href="/runs/{run.id}"
								>
									{run.is_workflow
										? runs_copy.workflow
										: runs_copy.agent}
								</a>
							</Table.Cell>
							<Table.Cell
								class="max-w-md truncate text-muted-foreground"
							>
								{run.instructions}
							</Table.Cell>
							<Table.Cell>
								<RunStatusBadge status={run.status} />
							</Table.Cell>
							<Table.Cell class="text-end tabular-nums">
								{run.attempts}
							</Table.Cell>
							<Table.Cell class="pe-4 text-end text-muted-foreground">
								{date_time(run.queued_at)}
							</Table.Cell>
						</Table.Row>
					{/each}
				</Table.Body>
			</Table.Root>
		</Card.Root>
	{/if}
</div>

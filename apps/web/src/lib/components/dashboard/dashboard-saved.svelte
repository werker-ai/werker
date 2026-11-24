<script lang="ts">
	import { saved_href } from '#lib/components/dashboard/dashboard-stats.js';
	import RunStatusBadge from '#lib/components/run-status-badge.svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Card from '#lib/components/ui/card/index.js';
	import { parse_time } from '#lib/duration.js';
	import { dashboard_copy } from '#lib/messaging.js';
	import { rerun_run } from '#lib/runs.remote.js';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import BotIcon from '@lucide/svelte/icons/bot';
	import RotateCwIcon from '@lucide/svelte/icons/rotate-cw';
	import WorkflowIcon from '@lucide/svelte/icons/workflow';
	import type { RunOverview } from '@werkerai/domain';
	import { toast } from 'svelte-sonner';

	/** Saved workflows and agents, each with its last run and Run again. */
	let { saved }: { saved: RunOverview['saved'] } = $props();

	type Saved = RunOverview['saved'][number];

	const date_time = (value: string) =>
		new Date(parse_time(value)).toLocaleString(undefined, {
			dateStyle: 'medium',
			timeStyle: 'short',
		});

	const can_run = (item: Saved) =>
		item.kind === 'workflow'
			? page.data.run_permissions.run_workflow
			: page.data.run_permissions.run_agent;

	// The saved item being started, so its button shows it and the
	// others wait.
	let starting = $state<string | null>(null);

	async function run_again(item: Saved) {
		if (!item.last_run_id) return;
		starting = item.id;

		try {
			await goto(`/runs/${await rerun_run(item.last_run_id)}`);
		} catch (error) {
			toast.error(
				error instanceof Error ? error.message : String(error),
			);
		} finally {
			starting = null;
		}
	}
</script>

<Card.Root>
	<Card.Header>
		<Card.Title>{dashboard_copy.saved}</Card.Title>
		<Card.Description>
			{dashboard_copy.saved_description}
		</Card.Description>
	</Card.Header>
	<Card.Content>
		{#if saved.length === 0}
			<p class="text-sm text-muted-foreground">
				{dashboard_copy.saved_empty}
			</p>
		{:else}
			<ul class="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
				{#each saved as item (item.id)}
					<li
						class="relative grid gap-3 rounded-lg border p-3 hover:bg-accent/40"
					>
						<div class="flex min-w-0 items-center gap-2">
							{#if item.kind === 'workflow'}
								<WorkflowIcon
									class="size-4 shrink-0 text-muted-foreground"
								/>
							{:else}
								<BotIcon
									class="size-4 shrink-0 text-muted-foreground"
								/>
							{/if}
							<!-- The link covers the tile; the button sits above it. -->
							<a
								class="truncate text-sm font-medium after:absolute after:inset-0 focus-visible:outline-none"
								href={saved_href(item)}
							>
								{item.name}
							</a>
							<span
								class="ms-auto shrink-0 text-xs text-muted-foreground tabular-nums"
							>
								{dashboard_copy.run_count(item.run_count)}
							</span>
						</div>
						<div
							class="flex min-h-8 items-center justify-between gap-2 text-xs text-muted-foreground"
						>
							{#if item.last_run_id && item.last_run_status && item.last_run_at}
								<span class="flex min-w-0 items-center gap-2">
									<RunStatusBadge status={item.last_run_status} />
									<span class="truncate">
										{date_time(item.last_run_at)}
									</span>
								</span>
								{#if can_run(item)}
									<Button
										variant="outline"
										size="sm"
										class="relative z-1"
										disabled={starting !== null}
										onclick={() => run_again(item)}
									>
										<RotateCwIcon />
										{starting === item.id
											? dashboard_copy.starting
											: dashboard_copy.run_again}
									</Button>
								{/if}
							{:else}
								{dashboard_copy.never_run}
							{/if}
						</div>
					</li>
				{/each}
			</ul>
		{/if}
	</Card.Content>
</Card.Root>

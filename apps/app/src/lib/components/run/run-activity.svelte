<script lang="ts">
	import Hint from '#lib/components/hint.svelte';
	import RunStatusBadge from '#lib/components/run/run-status-badge.svelte';
	import RunDuration from '#lib/components/run/run-duration.svelte';
	import RunProgress from '#lib/components/run/run-progress.svelte';
	import { runs_copy } from '#lib/messaging.js';
	import { run_title } from '#lib/run/feed.js';
	import { afterNavigate } from '$app/navigation';
	import MessageCircleQuestionMarkIcon from '@lucide/svelte/icons/message-circle-question-mark';
	import type { RunSummary } from '@werkerai/domain';
	import { Button } from '@werkerai/ui/button';
	import * as Popover from '@werkerai/ui/popover';

	/**
	 * In the header on every page: how many runs are in progress and
	 * how many wait for the user, opening a short list of them. Absent
	 * when there are none, so it takes no room on a quiet day.
	 */
	let { runs }: { runs: readonly RunSummary[] } = $props();

	const waiting = $derived(
		runs.filter((run) => run.status === 'needs_input'),
	);

	// Running runs first: they have progress to show. Queued ones only
	// wait, so they fill what is left of the short list.
	const working = $derived([
		...runs.filter((run) => run.status === 'running'),
		...runs.filter((run) => run.status === 'queued'),
	]);

	const shown = 5;

	let open = $state(false);

	afterNavigate(() => {
		open = false;
	});
</script>

{#snippet row(run: RunSummary, answer: boolean)}
	<li
		class="relative -mx-2 grid gap-1 rounded-md px-2 py-1.5 hover:bg-accent/50"
	>
		<!-- The link covers the row, so the whole row opens the run. -->
		<a
			class="truncate text-sm font-medium after:absolute after:inset-0 focus-visible:outline-none"
			href="/runs/{run.id}"
		>
			{run_title(run)}
		</a>
		<span
			class="flex items-center gap-2 text-xs text-muted-foreground"
		>
			{#if answer}
				{runs_copy.activity_answer}
			{:else}
				<RunStatusBadge status={run.status} />
			{/if}
			<RunProgress {run} />
			<span class="ms-auto"><RunDuration {run} /></span>
		</span>
	</li>
{/snippet}

{#snippet group(
	title: string,
	list: readonly RunSummary[],
	answer: boolean,
)}
	{#if list.length > 0}
		<section class="grid gap-1">
			<h3 class="text-xs font-medium text-muted-foreground">
				{title}
			</h3>
			<ul class="grid gap-0.5">
				{#each list.slice(0, shown) as run (run.id)}
					{@render row(run, answer)}
				{/each}
			</ul>
			{#if list.length > shown}
				<a
					href="/runs"
					class="text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
				>
					{runs_copy.activity_more(list.length - shown)}
				</a>
			{/if}
		</section>
	{/if}
{/snippet}

{#if waiting.length > 0 || working.length > 0}
	<Popover.Root bind:open>
		<Hint
			text={[
				waiting.length && runs_copy.waiting_count(waiting.length),
				working.length && runs_copy.active_count(working.length),
			]
				.filter(Boolean)
				.join(' · ')}
		>
			{#snippet child(hint_props)}
				<Popover.Trigger {...hint_props}>
					{#snippet child({ props })}
						<Button
							variant="outline"
							size="sm"
							class="gap-3 px-2.5 tabular-nums"
							aria-label={runs_copy.activity_label}
							{...props}
						>
							{#if waiting.length > 0}
								<span class="flex items-center gap-1.5 text-warning">
									<MessageCircleQuestionMarkIcon />
									{waiting.length}
								</span>
							{/if}
							{#if working.length > 0}
								<span class="flex items-center gap-1.5">
									<span class="relative flex size-2">
										<span
											class="absolute inline-flex size-full animate-ping rounded-full bg-success opacity-75 motion-reduce:hidden"
										></span>
										<span
											class="relative inline-flex size-2 rounded-full bg-success"
										></span>
									</span>
									{working.length}
								</span>
							{/if}
						</Button>
					{/snippet}
				</Popover.Trigger>
			{/snippet}
		</Hint>
		<Popover.Content align="end" class="grid w-80 gap-4">
			{@render group(runs_copy.activity_waiting, waiting, true)}
			{@render group(runs_copy.activity_working, working, false)}
		</Popover.Content>
	</Popover.Root>
{/if}

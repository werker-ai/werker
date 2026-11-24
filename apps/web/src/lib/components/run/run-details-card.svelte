<script lang="ts">
	import CopyButton from '#lib/components/copy-button.svelte';
	import RunDuration from '#lib/components/run/run-duration.svelte';
	import RunInterventions from '#lib/components/run/run-interventions.svelte';
	import RunUsage from '#lib/components/run/run-usage.svelte';
	import * as Card from '#lib/components/ui/card/index.js';
	import { runs_copy } from '#lib/messaging.js';
	import type { RunDetail, RunOutcome } from '@werkerai/domain';

	/** The run's model, attempts, times, usage and ID. */
	let {
		run,
		current,
		finished,
	}: {
		run: RunDetail;
		/** The run as the stream last reported it, else as loaded. */
		current: RunOutcome;
		/** Stopped, so its usage can be read. */
		finished: boolean;
	} = $props();

	const date_time = (value: string) =>
		new Date(value).toLocaleString(undefined, {
			dateStyle: 'medium',
			timeStyle: 'short',
		});
</script>

<Card.Root class="gap-3 py-4">
	<Card.Header class="px-4">
		<Card.Title class="text-sm">
			{runs_copy.details}
		</Card.Title>
	</Card.Header>
	<Card.Content class="px-4">
		<dl
			class="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-4 gap-y-2 text-sm"
		>
			<dt class="text-muted-foreground">
				{runs_copy.model}
			</dt>
			<dd class="truncate font-mono text-xs">
				{run.model_id}
			</dd>
			<dt class="text-muted-foreground">
				{runs_copy.attempts}
			</dt>
			<dd class="tabular-nums">{run.attempts}</dd>
			<dt class="text-muted-foreground">
				{runs_copy.queued}
			</dt>
			<dd>{date_time(run.queued_at)}</dd>
			<dt class="text-muted-foreground">
				{runs_copy.duration}
			</dt>
			<dd>
				<RunDuration
					run={current}
					fallback={current.started_at ? '—' : runs_copy.not_started}
				/>
			</dd>
			{#if finished}
				<RunUsage run_id={run.id} />
			{/if}
			<RunInterventions run_id={run.id} />
			<dt class="text-muted-foreground">{runs_copy.id}</dt>
			<dd class="flex min-w-0 items-center gap-1">
				<span class="truncate font-mono text-xs">
					{run.id}
				</span>
				<CopyButton value={run.id} label={runs_copy.copy_id} />
			</dd>
		</dl>
	</Card.Content>
</Card.Root>

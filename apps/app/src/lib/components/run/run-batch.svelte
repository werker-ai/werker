<!-- The jobs a run queued for its for_each step, one row per item: its status, its result or what it waits for, and its run. Read when the run has finished; Refresh reads them again. -->
<script lang="ts">
	import RunStatusBadge from '#lib/components/run/run-status-badge.svelte';
	import { markdown_line } from '#lib/markdown/markdown.js';
	import { runs_copy } from '#lib/messaging.js';
	import { get_run_batch } from '#lib/remote/run-record.remote.js';
	import RefreshCwIcon from '@lucide/svelte/icons/refresh-cw';
	import { active_run_statuses, status_in } from '@werkerai/domain';
	import { Button } from '@werkerai/ui/button';
	import * as Card from '@werkerai/ui/card';
	import * as Table from '@werkerai/ui/table';

	let { run_id }: { run_id: string } = $props();

	const jobs = $derived(await get_run_batch(run_id));

	const open = $derived(
		jobs.filter((job) => status_in(active_run_statuses, job.status))
			.length,
	);
</script>

{#if jobs.length}
	<Card.Root class="gap-3 py-5">
		<Card.Header class="px-5">
			<Card.Title class="text-base">{runs_copy.jobs}</Card.Title>
			<Card.Description>
				{runs_copy.jobs_description(open, jobs.length)}
			</Card.Description>
			<Card.Action>
				<Button
					variant="outline"
					size="sm"
					onclick={() => get_run_batch(run_id).refresh()}
				>
					<RefreshCwIcon />
					{runs_copy.refresh_jobs}
				</Button>
			</Card.Action>
		</Card.Header>
		<Card.Content class="px-5">
			<Table.Root aria-label={runs_copy.jobs_label}>
				<Table.Header>
					<Table.Row>
						<Table.Head>{runs_copy.job_item}</Table.Head>
						<Table.Head>{runs_copy.job_status}</Table.Head>
						<Table.Head>{runs_copy.job_result}</Table.Head>
					</Table.Row>
				</Table.Header>
				<Table.Body>
					{#each jobs as job (job.run_id)}
						<Table.Row>
							<Table.Cell class="font-medium">
								<a
									href={`/runs/${job.run_id}`}
									class="underline-offset-4 hover:underline"
									title={job.key}
								>
									{job.label}
								</a>
							</Table.Cell>
							<Table.Cell
								><RunStatusBadge status={job.status} /></Table.Cell
							>
							<Table.Cell
								class="max-w-md truncate text-muted-foreground"
								title={job.needs ?? markdown_line(job.result ?? '')}
							>
								{#if job.status === 'needs_input'}
									<a
										href={`/runs/${job.run_id}`}
										class="text-foreground underline underline-offset-4"
									>
										{runs_copy.job_waiting}
									</a>
									<span>{job.needs}</span>
								{:else}
									{markdown_line(job.result ?? '')}
								{/if}
							</Table.Cell>
						</Table.Row>
					{/each}
				</Table.Body>
			</Table.Root>
		</Card.Content>
	</Card.Root>
{/if}

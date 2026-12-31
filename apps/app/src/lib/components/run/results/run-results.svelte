<script lang="ts">
	import CopyButton from '#lib/components/copy-button.svelte';
	import Markdown from '#lib/components/markdown/markdown.svelte';
	import FileView from '#lib/components/run/results/file-view.svelte';
	import RunAccount from '#lib/components/run/results/run-account.svelte';
	import RunWorkarounds from '#lib/components/run/results/run-workarounds.svelte';
	import { shown_files } from '#lib/markdown/markdown.js';
	import { runs_copy } from '#lib/messaging.js';
	import { run_account } from '#lib/run/account.js';
	import { get_run_steps } from '#lib/remote/runs.remote.js';
	import * as Accordion from '@werkerai/ui/accordion';
	import { Badge } from '@werkerai/ui/badge';
	import * as Card from '@werkerai/ui/card';

	type Props = {
		run_id: string;
		/** Markdown: the last step's summary, or an agent run's answer. */
		result: string | null;
	};

	let { run_id, result }: Props = $props();

	// Mounted when the run stops, so this is read once it has settled.
	const steps = $derived(await get_run_steps(run_id));
	const files = $derived(steps.flatMap((step) => step.files));

	// What the steps said they checked, assumed and worked around.
	const account = $derived(run_account(steps));

	// Files the result shows with a ```file block are not listed again.
	const shown = $derived(shown_files(result ?? ''));

	const unlisted = $derived(
		files.filter(
			(file) => !shown.has(file.path) && !shown.has(file.name),
		),
	);
</script>

{#if result}
	<Card.Root class="gap-3 py-5">
		<Card.Header class="px-5">
			<Card.Title class="text-base">{runs_copy.result}</Card.Title>
			<Card.Action>
				<CopyButton value={result} />
			</Card.Action>
		</Card.Header>
		<Card.Content class="grid grid-cols-1 gap-4 px-5">
			<Markdown text={result} {files} {run_id} />
		</Card.Content>
	</Card.Root>
{/if}

{#if account}
	<Card.Root class="gap-3 py-5">
		<Card.Header class="px-5">
			<Card.Title class="text-base">{runs_copy.account}</Card.Title>
			<Card.Description>{runs_copy.account_note}</Card.Description>
			<Card.Action>
				<RunWorkarounds count={account.worked_around.length} />
			</Card.Action>
		</Card.Header>
		<Card.Content class="px-5">
			<RunAccount {account} />
		</Card.Content>
	</Card.Root>
{/if}

{#if unlisted.length}
	<section class="grid min-w-0 gap-3" aria-labelledby="run-files">
		<h2 id="run-files" class="text-sm font-medium">
			{runs_copy.files}
		</h2>
		{#each unlisted as file (file.id)}
			<FileView {run_id} {file} {files} />
		{/each}
	</section>
{/if}

{#if steps.length > 1}
	<section class="grid min-w-0 gap-3" aria-labelledby="step-results">
		<h2 id="step-results" class="text-sm font-medium">
			{runs_copy.step_results}
		</h2>
		<Accordion.Root type="multiple" class="rounded-lg border px-4">
			{#each steps as step (`${step.resume}:${step.position}`)}
				<Accordion.Item value={`${step.resume}:${step.position}`}>
					<Accordion.Trigger>
						<span class="flex min-w-0 items-center gap-2">
							<span class="text-muted-foreground tabular-nums">
								{step.position + 1}.
							</span>
							<span class="truncate">{step.name}</span>
							<Badge
								variant={
									step.status === 'failed'
										? 'destructive'
										: 'secondary'
								}
							>
								{runs_copy.step_result_status[step.status]}
							</Badge>
							<RunWorkarounds
								count={step.account?.worked_around.length}
							/>
						</span>
					</Accordion.Trigger>
					<Accordion.Content class="grid grid-cols-1 gap-3">
						{#if step.reason}
							<p class="text-sm text-muted-foreground">
								{step.reason}
							</p>
						{/if}
						{#if step.summary}
							<Markdown text={step.summary} {files} {run_id} />
						{:else if !step.reason}
							<p class="text-sm text-muted-foreground">
								{runs_copy.no_summary}
							</p>
						{/if}
						{#if step.account}
							<RunAccount account={step.account} />
						{/if}
						{#each step.files as file (file.id)}
							<FileView {run_id} {file} {files} />
						{/each}
					</Accordion.Content>
				</Accordion.Item>
			{/each}
		</Accordion.Root>
	</section>
{/if}

<script lang="ts">
	import RunStatusBadge from '#lib/components/run-status-badge.svelte';
	import * as Alert from '#lib/components/ui/alert/index.js';
	import * as Card from '#lib/components/ui/card/index.js';
	import * as Empty from '#lib/components/ui/empty/index.js';
	import { product, runs_copy } from '#lib/messaging.js';
	import { get_run } from '#lib/runs.remote.js';
	import { page } from '$app/state';
	import type { RunEvent, RunOutcome } from '@werkerai/domain';

	const run = $derived(await get_run(page.params.id ?? ''));

	let events = $state<RunEvent[]>([]);
	let live = $state<RunOutcome | undefined>();
	const current = $derived<RunOutcome>(live ?? run);

	// Follows the run's event stream while the page is mounted; the
	// attachment reruns when the run changes and closes the stream on
	// teardown.
	const follow_run = (_node: HTMLElement) => {
		const id = run.id;
		events = [];
		live = undefined;
		const source = new EventSource(`/runs/${id}/events`);
		source.addEventListener('run-event', (message) => {
			const event: RunEvent = JSON.parse(message.data);
			if (!events.some((e) => e.id === event.id)) events.push(event);
		});
		source.addEventListener('run-status', (message) => {
			live = JSON.parse(message.data);
			if (live?.status === 'done' || live?.status === 'failed')
				source.close();
		});
		return () => source.close();
	};

	const time = (at: string) => new Date(at).toLocaleTimeString();
</script>

<svelte:head>
	<title>{runs_copy.title} | {product.name}</title>
</svelte:head>

<div class="flex max-w-4xl flex-col p-4 md:p-6" {@attach follow_run}>
	<header>
		<div class="flex items-center gap-3">
			<h1 class="text-2xl font-semibold tracking-tight">
				{run.is_workflow ? runs_copy.workflow : runs_copy.agent}
			</h1>
			<RunStatusBadge status={current.status} />
		</div>
		<p class="mt-2 text-muted-foreground">{run.instructions}</p>
		<p class="mt-1 text-xs text-muted-foreground">
			{runs_copy.model}: {run.model_id}
		</p>
	</header>

	<section class="mt-8" aria-labelledby="events">
		<h2 id="events" class="font-semibold">{runs_copy.events}</h2>
		{#if events.length === 0}
			<Empty.Root class="mt-3 border border-dashed">
				<Empty.Header>
					<Empty.Description>
						{current.status === 'done' || current.status === 'failed'
							? runs_copy.no_events_finished
							: runs_copy.no_events}
					</Empty.Description>
				</Empty.Header>
			</Empty.Root>
		{:else}
			<Card.Root class="mt-3 py-0">
				<ol class="divide-y">
					{#each events as event (event.id)}
						<li class="px-4 py-3 text-sm">
							<div
								class="flex justify-between gap-4 text-xs text-muted-foreground"
							>
								<span class="font-mono">{event.kind}</span>
								<span>{time(event.at)}</span>
							</div>
							<p class="mt-1 wrap-break-word whitespace-pre-wrap">
								{event.text}
							</p>
						</li>
					{/each}
				</ol>
			</Card.Root>
		{/if}
	</section>

	{#if current.result}
		<section class="mt-8" aria-labelledby="result">
			<h2 id="result" class="font-semibold">{runs_copy.result}</h2>
			<Card.Root class="mt-3 py-0">
				<pre
					class="p-4 text-sm wrap-break-word whitespace-pre-wrap">{current.result}</pre>
			</Card.Root>
		</section>
	{/if}
	{#if current.error}
		<Alert.Root variant="destructive" class="mt-8">
			<Alert.Title>{runs_copy.error}</Alert.Title>
			<Alert.Description>{current.error}</Alert.Description>
		</Alert.Root>
	{/if}
</div>

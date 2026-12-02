<!-- The result of the latest run that finished. -->
<script lang="ts">
	import Markdown from '#lib/components/markdown/markdown.svelte';
	import { item_copy } from '#lib/messaging.js';
	import { date_and_time } from '#lib/observability/format.js';
	import {
		get_run_detail,
		get_run_steps,
	} from '#lib/remote/runs.remote.js';
	import type { RunSummary } from '@werkerai/domain';
	import { Button } from '@werkerai/ui/button';
	import * as Card from '@werkerai/ui/card';
	import * as Empty from '@werkerai/ui/empty';

	let { run }: { run: RunSummary | undefined } = $props();

	const [detail, steps] = $derived(
		run
			? await Promise.all([
					get_run_detail(run.id),
					get_run_steps(run.id),
				])
			: [undefined, []],
	);

	const files = $derived(steps.flatMap((step) => step.files));
</script>

{#if detail?.result}
	<Card.Root class="gap-3 py-5">
		<Card.Header class="px-5">
			<Card.Title class="text-base">
				{item_copy.latest_result}
			</Card.Title>
			<Card.Description>
				{date_and_time(detail.finished_at ?? detail.queued_at)}
			</Card.Description>
			<Card.Action>
				<Button
					variant="outline"
					size="sm"
					href={`/runs/${detail.id}`}
				>
					{item_copy.open_run}
				</Button>
			</Card.Action>
		</Card.Header>
		<Card.Content class="grid grid-cols-1 gap-4 px-5">
			<Markdown text={detail.result} {files} run_id={detail.id} />
		</Card.Content>
	</Card.Root>
{:else}
	<Empty.Root class="border border-dashed py-10">
		<Empty.Header>
			<Empty.Description>{item_copy.no_result}</Empty.Description>
		</Empty.Header>
	</Empty.Root>
{/if}

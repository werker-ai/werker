<!-- What the latest run needs or is doing, read from its detail (current-run.svelte decides whether there is anything to say). -->
<script lang="ts">
	import NeedsInput from '#lib/components/run/needs-input.svelte';
	import { item_copy } from '#lib/messaging.js';
	import { slide_open } from '#lib/motion.js';
	import { get_run_detail } from '#lib/remote/runs.remote.js';
	import type { RunSummary } from '@werkerai/domain';
	import * as Alert from '@werkerai/ui/alert';

	let { run }: { run: RunSummary } = $props();

	const detail = $derived(await get_run_detail(run.id));
</script>

{#if
	detail.status === 'needs_input' &&
	detail.needs &&
	detail.resumes !== undefined
}
	<div transition:slide_open>
		<NeedsInput
			run_id={detail.id}
			needs={detail.needs}
			resumes={detail.resumes}
			setup={detail.setup}
			onanswered={() => void get_run_detail(run.id).refresh()}
		/>
	</div>
{:else if detail.status === 'failed'}
	<div transition:slide_open>
		<Alert.Root variant="destructive">
			<Alert.Title>{item_copy.failed}</Alert.Title>
			<Alert.Description class="wrap-anywhere">
				{detail.error}
				<a class="underline" href={`/runs/${detail.id}`}>
					{item_copy.open_run}
				</a>
			</Alert.Description>
		</Alert.Root>
	</div>
{:else if detail.status === 'running' || detail.status === 'queued'}
	<div transition:slide_open>
		<Alert.Root>
			<Alert.Description role="status">
				{detail.status === 'running'
					? item_copy.working
					: item_copy.queued}
				<a class="underline" href={`/runs/${detail.id}`}>
					{item_copy.open_run}
				</a>
			</Alert.Description>
		</Alert.Root>
	</div>
{/if}

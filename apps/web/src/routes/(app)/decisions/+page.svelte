<script lang="ts">
	import CreationQuestions from '#lib/components/creation/creation-questions.svelte';
	import PageHeader from '#lib/components/page-header.svelte';
	import NeedsInput from '#lib/components/run/needs-input.svelte';
	import * as Empty from '#lib/components/ui/empty/index.js';
	import { runs_copy } from '#lib/messaging.js';
	import { run_kind_label } from '#lib/run-actions.js';
	import { watch_decisions } from '#lib/runs.remote.js';
	import { page } from '$app/state';
	import InboxIcon from '@lucide/svelte/icons/inbox';

	const feed = watch_decisions();
	const decisions = $derived(feed.current ?? []);
</script>

<svelte:head><title>{runs_copy.decisions}</title></svelte:head>

<div class="mx-auto flex w-full max-w-6xl flex-col gap-6 p-4 md:p-6">
	<PageHeader title={runs_copy.decisions} />
	<p aria-live="polite">
		{feed.current
			? runs_copy.waiting_count(decisions.length)
			: runs_copy.decisions_loading}
	</p>
	{#if feed.current && decisions.length === 0}
		<Empty.Root class="border border-dashed">
			<Empty.Header>
				<Empty.Media variant="icon"><InboxIcon /></Empty.Media>
				<Empty.Description>
					{runs_copy.decisions_empty}
				</Empty.Description>
			</Empty.Header>
		</Empty.Root>
	{/if}
	{#each decisions as decision (decision.id)}
		<section class="grid gap-2">
			<p id={`decision-${decision.id}-name`} class="font-medium">
				{decision.agent_name ??
					decision.workflow_name ??
					run_kind_label(decision)}
			</p>
			<p class="whitespace-pre-wrap">
				{decision.request ?? decision.instructions}
			</p>
			<a
				id={`decision-${decision.id}-link`}
				class="text-primary underline"
				href="/runs/{decision.id}"
				aria-labelledby={`decision-${decision.id}-link decision-${decision.id}-name`}
			>
				{runs_copy.open_run}
			</a>
			{#if decision.factory_id && decision.thread_id}
				<a
					class="text-primary underline"
					href="/factories/{decision.factory_id}/threads/{decision.thread_id}"
				>
					{runs_copy.open_thread}
				</a>
			{/if}
			{#if decision.needs && decision.resumes !== undefined}
				{#if page.data.run_permissions.run_workflow && decision.questions?.length}
					<!-- Creation asked, before any work is saved: its own fields. -->
					<CreationQuestions
						run_id={decision.id}
						questions={decision.questions}
						resumes={decision.resumes}
						onanswered={() => {}}
					/>
				{:else if page.data.run_permissions.run_workflow}
					<NeedsInput
						run_id={decision.id}
						needs={decision.needs}
						resumes={decision.resumes}
						setup={decision.setup}
						onanswered={() => {}}
					/>
				{:else}
					<p class="whitespace-pre-wrap">{decision.needs}</p>
				{/if}
			{/if}
		</section>
	{/each}
</div>

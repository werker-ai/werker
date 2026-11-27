<!-- The factory page's right column: the questions waiting on the person, then the project. -->
<script lang="ts">
	import type { MemberMark } from '#lib/factory/marks.js';
	import { open_questions } from '#lib/factory/status.js';
	import { factory_page_copy as copy } from '#lib/messaging.js';
	import { slide_open } from '#lib/motion.js';
	import { page } from '$app/state';
	import type { FactoryStatus } from '@werkerai/domain';
	import ProjectCard from './project-card.svelte';
	import WaitingCard from './waiting-card.svelte';

	let {
		factory_id,
		marks,
		status,
	}: {
		factory_id: string;
		marks: ReadonlyMap<string, MemberMark>;
		status: FactoryStatus | undefined;
	} = $props();

	const questions = $derived(status ? open_questions(status) : []);

	const can_run = $derived(
		page.data.run_permissions?.run_workflow ?? false,
	);
</script>

<aside class="grid min-w-0 content-start gap-4">
	{#if questions.length}
		<section
			transition:slide_open
			aria-label={copy.questions}
			class="grid gap-2"
		>
			<h2 class="text-xs font-semibold text-warning">
				{copy.questions}
			</h2>
			{#each questions as question (question.run_id)}
				<div transition:slide_open>
					<WaitingCard
						{question}
						member={marks.get(question.agent_id)}
						room_href={`/factories/${factory_id}/threads/${question.thread_id}`}
						can_answer={can_run}
					/>
				</div>
			{/each}
		</section>
	{/if}
	{#if status?.project}
		<ProjectCard project={status.project} {can_run} />
	{:else if status}
		<p
			class="rounded-xl border border-dashed p-4 text-sm text-muted-foreground"
		>
			{copy.no_project}
		</p>
	{/if}
</aside>

<!-- A member's question to the person, answered in place through the same form /decisions leads to (answer_run). -->
<script lang="ts">
	import type { MemberMark } from '#lib/factory/marks.js';
	import {
		factory_page_copy as copy,
		runs_copy,
	} from '#lib/messaging.js';
	import { answer_run } from '#lib/remote/runs.remote.js';
	import ArrowUpRightIcon from '@lucide/svelte/icons/arrow-up-right';
	import type { FactoryActiveTurn } from '@werkerai/domain';
	import * as Alert from '@werkerai/ui/alert';
	import { Button } from '@werkerai/ui/button';
	import { Textarea } from '@werkerai/ui/textarea';
	import MemberMarkView from './member-mark.svelte';

	let {
		question,
		member,
		room_href,
		can_answer,
	}: {
		/** A turn waiting for the person's answer. */
		question: Pick<
			FactoryActiveTurn,
			'run_id' | 'needs' | 'resumes' | 'subject'
		>;
		member: MemberMark | undefined;
		/** Its room, when the card is shown outside it. */
		room_href?: string;
		/** Whether the viewer's role may answer runs. */
		can_answer: boolean;
	} = $props();

	const instance = $derived(
		answer_run.for(`${question.run_id}-${question.resumes}`),
	);

	const fields = $derived(instance.fields);
	const field_id = $derived(`answer-${question.run_id}`);
</script>

<article
	aria-label={question.needs ?? runs_copy.needs_title}
	class="grid gap-2.5 rounded-xl border border-warning/50 bg-card p-3 text-sm"
	data-submit-scope
>
	<p
		id={`${field_id}-question`}
		class="font-medium wrap-anywhere whitespace-pre-wrap"
	>
		{question.needs}
	</p>
	<p
		class="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground"
	>
		<MemberMarkView {member} size="sm" />
		<span class="min-w-0 truncate">
			{copy.asked_by(member?.name ?? '', question.subject)}
		</span>
		{#if room_href}
			<a
				href={room_href}
				class="ms-auto inline-flex shrink-0 items-center gap-0.5 rounded-sm underline-offset-4 hover:text-foreground hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
				aria-label={copy.open_room}
			>
				<ArrowUpRightIcon class="size-3" />
			</a>
		{/if}
	</p>
	{#if can_answer}
		<form
			{...instance.enhance(async ({ submit }) => {
				await submit();
			})}
			class="grid gap-2"
		>
			<input {...fields.run_id.as('hidden', question.run_id)} />
			<input
				{...fields.resumes.as('hidden', String(question.resumes))}
			/>
			<label class="sr-only" for={field_id}>{runs_copy.answer}</label>
			<Textarea
				id={field_id}
				aria-describedby={`${field_id}-question`}
				rows={2}
				placeholder={runs_copy.answer}
				{...fields.answer.as('text')}
			/>
			{#each fields.allIssues() ?? [] as issue, index (index)}
				<Alert.Root variant="destructive">
					<Alert.Description>{issue.message}</Alert.Description>
				</Alert.Root>
			{/each}
			<Button
				type="submit"
				size="sm"
				class="justify-self-start"
				disabled={instance.pending > 0}
			>
				{instance.pending > 0
					? runs_copy.sending_answer
					: runs_copy.send_answer}
			</Button>
		</form>
	{/if}
</article>

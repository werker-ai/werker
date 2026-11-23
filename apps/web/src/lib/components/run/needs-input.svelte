<script lang="ts">
	import * as Alert from '#lib/components/ui/alert/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Card from '#lib/components/ui/card/index.js';
	import { Textarea } from '#lib/components/ui/textarea/index.js';
	import { plan_copy, runs_copy } from '#lib/messaging.js';
	import { answer_run } from '#lib/runs.remote.js';
	import CircleAlertIcon from '@lucide/svelte/icons/circle-alert';
	import MessageCircleQuestionMarkIcon from '@lucide/svelte/icons/message-circle-question-mark';
	import type { NeedState } from '@werkerai/domain';

	type Props = {
		run_id: string;
		/** What the step asked. */
		needs: string;
		resumes: number;
		/**
		 * What the saved work needs that is not set up. The run waits for
		 * that, not for an answer: there is nothing to type, only to
		 * continue once it is set up.
		 */
		setup?: readonly NeedState[] | null | undefined;
		/** Called once the answer is in and the run is queued again. */
		onanswered: () => void;
	};

	let { run_id, needs, resumes, setup, onanswered }: Props = $props();

	const instance = $derived(answer_run.for(`${run_id}-${resumes}`));
	const fields = $derived(instance.fields);
	const answer_id = $derived(`run-answer-${run_id}-${resumes}`);
</script>

<Card.Root class="gap-3 border-warning/50 py-5">
	<Card.Header class="px-5">
		<Card.Title class="flex items-center gap-2 text-base">
			<MessageCircleQuestionMarkIcon class="size-4 text-warning" />
			{setup?.length ? runs_copy.setup_title : runs_copy.needs_title}
		</Card.Title>
		<Card.Description>
			{setup?.length
				? runs_copy.setup_description
				: runs_copy.needs_description}
		</Card.Description>
	</Card.Header>
	<Card.Content class="px-5">
		<form
			{...instance.enhance(async ({ submit }) => {
				await submit();
				if (!fields.allIssues()?.length) onanswered();
			})}
			class="grid gap-3"
		>
			<input {...fields.run_id.as('hidden', run_id)} />
			<input {...fields.resumes.as('hidden', String(resumes))} />
			{#if setup?.length}
				<ul class="grid gap-2 text-sm">
					{#each setup as need, index (index)}
						<li class="flex items-start gap-2">
							<CircleAlertIcon
								class="mt-0.5 size-4 shrink-0 text-warning"
							/>
							<div class="grid min-w-0 gap-0.5">
								<p class="wrap-anywhere">{plan_copy.need(need)}</p>
								{#if need.missing}
									<p class="text-xs text-muted-foreground">
										{plan_copy.missing[need.missing](need)}
									</p>
								{/if}
							</div>
						</li>
					{/each}
				</ul>
				<input
					{...fields.answer.as('hidden', runs_copy.setup_answer)}
				/>
			{:else}
				<p
					id={`${answer_id}-question`}
					class="text-sm font-medium whitespace-pre-wrap"
				>
					{needs}
				</p>
				<label
					id={`${answer_id}-label`}
					class="sr-only"
					for={answer_id}
				>
					{runs_copy.answer}
				</label>
				<Textarea
					id={answer_id}
					aria-labelledby={`${answer_id}-label ${answer_id}-question`}
					rows={3}
					placeholder={runs_copy.answer}
					{...fields.answer.as('text')}
				/>
			{/if}
			{#each fields.allIssues() ?? [] as issue, index (index)}
				<Alert.Root variant="destructive">
					<Alert.Description>{issue.message}</Alert.Description>
				</Alert.Root>
			{/each}
			<div>
				<Button
					type="submit"
					size="sm"
					disabled={instance.pending > 0}
				>
					{#if setup?.length}
						{runs_copy.setup_continue}
					{:else if instance.pending > 0}
						{runs_copy.sending_answer}
					{:else}
						{runs_copy.send_answer}
					{/if}
				</Button>
			</div>
		</form>
	</Card.Content>
</Card.Root>

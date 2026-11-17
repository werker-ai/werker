<script lang="ts">
	import * as Alert from '#lib/components/ui/alert/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Card from '#lib/components/ui/card/index.js';
	import { Textarea } from '#lib/components/ui/textarea/index.js';
	import { runs_copy } from '#lib/messaging.js';
	import { answer_run } from '#lib/runs.remote.js';
	import MessageCircleQuestionMarkIcon from '@lucide/svelte/icons/message-circle-question-mark';

	type Props = {
		run_id: string;
		/** What the step asked. */
		needs: string;
		resumes: number;
		/** Called once the answer is in and the run is queued again. */
		onanswered: () => void;
	};

	let { run_id, needs, resumes, onanswered }: Props = $props();

	const instance = $derived(answer_run.for(`${run_id}-${resumes}`));
	const fields = $derived(instance.fields);
	const answer_id = $derived(`run-answer-${run_id}-${resumes}`);
</script>

<Card.Root class="gap-3 border-warning/50 py-5">
	<Card.Header class="px-5">
		<Card.Title class="flex items-center gap-2 text-base">
			<MessageCircleQuestionMarkIcon class="size-4 text-warning" />
			{runs_copy.needs_title}
		</Card.Title>
		<Card.Description>{runs_copy.needs_description}</Card.Description>
	</Card.Header>
	<Card.Content class="px-5">
		<form
			{...instance.enhance(async ({ submit }) => {
				await submit();
				if (!fields.allIssues()?.length) onanswered();
			})}
			class="grid gap-3"
		>
			<p
				id={`${answer_id}-question`}
				class="text-sm font-medium whitespace-pre-wrap"
			>
				{needs}
			</p>
			<input {...fields.run_id.as('hidden', run_id)} />
			<input {...fields.resumes.as('hidden', String(resumes))} />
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
					{instance.pending > 0
						? runs_copy.sending_answer
						: runs_copy.send_answer}
				</Button>
			</div>
		</form>
	</Card.Content>
</Card.Root>

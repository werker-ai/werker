<script lang="ts">
	import * as Alert from '#lib/components/ui/alert/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Card from '#lib/components/ui/card/index.js';
	import * as Field from '#lib/components/ui/field/index.js';
	import { Textarea } from '#lib/components/ui/textarea/index.js';
	import { creation_copy } from '#lib/messaging.js';
	import { answer_creation } from '#lib/runs.remote.js';
	import type { CreationQuestion } from '@werkerai/domain';

	type Props = {
		run_id: string;
		/** What creation needs, one field each. */
		questions: readonly CreationQuestion[];
		resumes: number;
		/** Called once the answers are in and creation is queued again. */
		onanswered: () => void;
	};

	let { run_id, questions, resumes, onanswered }: Props = $props();

	const instance = $derived(
		answer_creation.for(`${run_id}-${resumes}`),
	);

	const fields = $derived(instance.fields);
	const base_id = $derived(`creation-${run_id}-${resumes}`);
</script>

<Card.Root class="gap-4 border-warning/50 py-5">
	<Card.Header class="px-5">
		<Card.Title class="text-base">
			{creation_copy.questions_title}
		</Card.Title>
		<Card.Description>
			{creation_copy.questions_description}
		</Card.Description>
	</Card.Header>
	<Card.Content class="px-5">
		<form
			{...instance.enhance(async ({ submit }) => {
				await submit();
				if (!fields.allIssues()?.length) onanswered();
			})}
			class="grid gap-5"
		>
			<input {...fields.run_id.as('hidden', run_id)} />
			<input {...fields.resumes.as('hidden', String(resumes))} />
			<Field.Group>
				{#each questions as question, index (index)}
					<Field.Field>
						<Field.Label for={`${base_id}-${index}`}>
							{question.label}
						</Field.Label>
						<Textarea
							id={`${base_id}-${index}`}
							aria-describedby={`${base_id}-${index}-help`}
							rows={2}
							required
							placeholder={question.example ?? ''}
							{...fields.answers[index].as('text')}
						/>
						<Field.Description id={`${base_id}-${index}-help`}>
							{question.question}
						</Field.Description>
					</Field.Field>
				{/each}
			</Field.Group>
			{#each fields.allIssues() ?? [] as issue, index (index)}
				<Alert.Root variant="destructive">
					<Alert.Description>{issue.message}</Alert.Description>
				</Alert.Root>
			{/each}
			<div>
				<Button type="submit" disabled={instance.pending > 0}>
					{instance.pending > 0
						? creation_copy.continuing
						: creation_copy.continue}
				</Button>
			</div>
		</form>
	</Card.Content>
</Card.Root>

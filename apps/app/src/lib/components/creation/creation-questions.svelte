<script lang="ts">
	import { shaping_copy } from '#lib/messaging.js';
	import { answer_creation } from '#lib/remote/runs.remote.js';
	import {
		chosen_answer,
		initial_choice,
		offered_answers,
		other_pick,
	} from '#lib/creation/shaping.js';
	import type { CreationQuestion } from '@werkerai/domain';
	import { typed_answer_problem } from '@werkerai/rules';
	import * as Alert from '@werkerai/ui/alert';
	import { Badge } from '@werkerai/ui/badge';
	import { Button } from '@werkerai/ui/button';
	import * as Card from '@werkerai/ui/card';
	import * as Field from '@werkerai/ui/field';
	import { Input } from '@werkerai/ui/input';
	import { Label } from '@werkerai/ui/label';
	import * as RadioGroup from '@werkerai/ui/radio-group';
	import { Textarea } from '@werkerai/ui/textarea';

	type Props = {
		run_id: string;
		/** What creation asks, one field each. */
		questions: readonly CreationQuestion[];
		resumes: number;
		/** The form's id, so "just do it now" can submit it from outside. */
		form_id: string;
		/** Earlier answers, when the person came back from the brief. */
		answers?: readonly string[] | undefined;
		/** Leaves the card without answering, back to the brief. */
		oncancel?: (() => void) | undefined;
		/** Called once the answers are in and creation is queued again. */
		onanswered: () => void;
	};

	let {
		run_id,
		questions,
		resumes,
		form_id,
		answers,
		oncancel,
		onanswered,
	}: Props = $props();

	const instance = $derived(
		answer_creation.for(`${run_id}-${resumes}`),
	);

	const fields = $derived(instance.fields);
	const base_id = $derived(`creation-${run_id}-${resumes}`);

	// The card is made anew for each stop, so its first state is enough.
	const first_choices = () =>
		questions.map((question, index) =>
			initial_choice(question, answers?.[index]),
		);

	const choices = $state(first_choices());

	const chosen = $derived(
		questions.map((question, index) =>
			chosen_answer(question, choices[index]!),
		),
	);

	// Typed text that does not fit its question, such as an email
	// address without a domain. An empty answer only keeps Continue off.
	const problems = $derived(
		questions.map((question, index) =>
			typed_answer_problem(question, chosen[index] ?? ''),
		),
	);

	const ready = $derived(
		chosen.every(Boolean) && problems.every((problem) => !problem),
	);

	// A problem shows once its field has been left, not while typing.
	const left = $state<boolean[]>([]);
</script>

<Card.Root class="gap-4 border-warning/50 py-5">
	<Card.Header class="px-5">
		<Card.Title class="text-base">
			{shaping_copy.questions_title}
		</Card.Title>
		<Card.Description>
			{shaping_copy.questions_description}
		</Card.Description>
	</Card.Header>
	<Card.Content class="px-5">
		<form
			id={form_id}
			{...instance.enhance(async ({ submit }) => {
				await submit();
				if (!fields.allIssues()?.length) onanswered();
			})}
			class="grid gap-6"
		>
			<input {...fields.run_id.as('hidden', run_id)} />
			<input {...fields.resumes.as('hidden', String(resumes))} />
			<Field.Group>
				{#each questions as question, index (index)}
					{const offered = $derived(offered_answers(question))}
					{const choice = $derived(choices[index]!)}
					{const id = $derived(`${base_id}-${index}`)}
					{const problem = $derived(
						left[index] ? problems[index] : null,
					)}
					<Field.Set>
						<Field.Legend variant="label">
							{question.label}
						</Field.Legend>
						<Field.Description>{question.question}</Field.Description>
						<input
							{...fields.answers[index]!.as(
								'hidden',
								chosen_answer(question, choice),
							)}
						/>
						{#if offered.length}
							<RadioGroup.Root
								bind:value={choice.pick}
								aria-label={question.label}
							>
								{#each offered as answer, at (at)}
									<div class="flex items-start gap-3">
										<RadioGroup.Item
											value={String(at)}
											id={`${id}-${at}`}
											class="mt-0.5"
										/>
										<Label
											for={`${id}-${at}`}
											class="flex flex-wrap items-center gap-2 font-normal"
										>
											<span>{answer}</span>
											{#if at === 0 && question.recommended}
												<Badge variant="secondary">
													{shaping_copy.recommended}
												</Badge>
											{/if}
										</Label>
									</div>
								{/each}
								<div class="flex items-start gap-3">
									<RadioGroup.Item
										value={other_pick}
										id={`${id}-other`}
										class="mt-0.5"
									/>
									<Label for={`${id}-other`} class="font-normal">
										{shaping_copy.other}
									</Label>
								</div>
							</RadioGroup.Root>
						{/if}
						{#if choice.pick === other_pick}
							{const text = $derived({
								id: `${id}-text`,
								'aria-label': shaping_copy.other_label(
									question.label,
								),
								'aria-invalid': problem ? true : undefined,
								'aria-describedby': problem
									? `${id}-error`
									: undefined,
								onblur: () => (left[index] = true),
							})}
							{#if question.format === 'email'}
								<Input
									{...text}
									type="email"
									autocomplete="email"
									placeholder={
										question.example ?? shaping_copy.email_placeholder
									}
									bind:value={choice.other}
								/>
							{:else}
								<Textarea
									{...text}
									rows={2}
									placeholder={
										question.example ?? shaping_copy.other_placeholder
									}
									bind:value={choice.other}
								/>
							{/if}
							{#if problem}
								<Field.Error id={`${id}-error`}>
									{problem}
								</Field.Error>
							{/if}
						{/if}
					</Field.Set>
				{/each}
			</Field.Group>
			{#each fields.allIssues() ?? [] as issue, index (index)}
				<Alert.Root variant="destructive">
					<Alert.Description>{issue.message}</Alert.Description>
				</Alert.Root>
			{/each}
			<div class="flex flex-wrap items-center gap-2">
				<Button
					type="submit"
					disabled={instance.pending > 0 || !ready}
				>
					{instance.pending > 0
						? shaping_copy.continuing
						: shaping_copy.continue}
				</Button>
				{#if oncancel}
					<Button type="button" variant="ghost" onclick={oncancel}>
						{shaping_copy.back_to_brief}
					</Button>
				{/if}
			</div>
		</form>
	</Card.Content>
</Card.Root>

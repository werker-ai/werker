<script lang="ts">
	import { workflows_copy } from '#lib/messaging.js';
	import {
		step_decide_actions,
		type StepDecideAction,
	} from '@werkerai/domain';
	import * as Field from '@werkerai/ui/field';
	import { Input } from '@werkerai/ui/input';
	import * as Select from '@werkerai/ui/select';
	import { Switch } from '@werkerai/ui/switch';
	import { new_decide, type DraftDecide } from './workflow-draft.js';

	let { decide = $bindable() }: { decide: DraftDecide | null } =
		$props();

	const action = (value: string) =>
		step_decide_actions.find((each) => each === value) ?? 'go_on';

	const answers = [
		{ key: 'on_yes', label: workflows_copy.decide_on_yes },
		{ key: 'on_no', label: workflows_copy.decide_on_no },
	] as const;

	const set = (key: 'on_yes' | 'on_no', value: StepDecideAction) => {
		if (decide) decide[key] = value;
	};
</script>

<Field.Field>
	<label class="flex items-center gap-3 text-sm">
		<Switch
			checked={decide !== null}
			onCheckedChange={(on) => (decide = on ? new_decide() : null)}
		/>
		{workflows_copy.decide}
	</label>
	<Field.Description>
		{workflows_copy.decide_description}
	</Field.Description>
	{#if decide}
		<Field.Label for="step-decide-question">
			{workflows_copy.decide_question}
		</Field.Label>
		<Input
			id="step-decide-question"
			placeholder={workflows_copy.decide_question_placeholder}
			bind:value={decide.question}
		/>
		<Field.Label for="step-decide-true">
			{workflows_copy.decide_if_true}
		</Field.Label>
		<Input
			id="step-decide-true"
			placeholder={workflows_copy.decide_if_true_placeholder}
			bind:value={decide.if_true}
		/>
		<Field.Label for="step-decide-false">
			{workflows_copy.decide_if_false}
		</Field.Label>
		<Input
			id="step-decide-false"
			placeholder={workflows_copy.decide_if_false_placeholder}
			bind:value={decide.if_false}
		/>
		<div class="grid gap-3">
			{#each answers as answer (answer.key)}
				<div class="grid gap-2">
					<Field.Label for={`step-decide-${answer.key}`}>
						{answer.label}
					</Field.Label>
					<Select.Root
						type="single"
						value={decide[answer.key]}
						onValueChange={(value) => set(answer.key, action(value))}
					>
						<Select.Trigger
							id={`step-decide-${answer.key}`}
							class="w-full"
						>
							{workflows_copy.decide_action[decide[answer.key]]}
						</Select.Trigger>
						<Select.Content>
							{#each step_decide_actions as each (each)}
								<Select.Item
									value={each}
									label={workflows_copy.decide_action[each]}
								/>
							{/each}
						</Select.Content>
					</Select.Root>
				</div>
			{/each}
		</div>
	{/if}
</Field.Field>

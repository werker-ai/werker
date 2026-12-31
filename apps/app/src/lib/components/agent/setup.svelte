<!-- An agent's role and task to read, then to edit; its schedule, equipment and where it is used. -->
<script lang="ts">
	import AgentEquipment from '#lib/components/agent/equipment.svelte';
	import AgentText from '#lib/components/agent/text.svelte';
	import ScheduleCard from '#lib/components/schedule/schedule-card.svelte';
	import { agents_copy, item_copy } from '#lib/messaging.js';
	import { slide_open } from '#lib/motion.js';
	import {
		update_agent,
		type get_agent,
	} from '#lib/remote/workflows.remote.js';
	import type { RunModel } from '@werkerai/domain';
	import * as Alert from '@werkerai/ui/alert';
	import { Button } from '@werkerai/ui/button';
	import * as Card from '@werkerai/ui/card';
	import * as Field from '@werkerai/ui/field';
	import { Textarea } from '@werkerai/ui/textarea';

	let {
		agent,
		models,
		can_edit,
	}: {
		agent: Awaited<ReturnType<typeof get_agent>>;
		models: readonly RunModel[];
		can_edit: boolean;
	} = $props();

	const edit_form = $derived(update_agent.for(agent.id));
	const fields = $derived(edit_form.fields);

	let editing = $state(false);

	function cancel() {
		fields.instructions.set(agent.instructions);
		fields.task.set(agent.task);
		editing = false;
	}
</script>

<div
	class="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_26rem]"
>
	<div class="grid min-w-0 gap-6">
		{#if editing}
			<div transition:slide_open>
				<Card.Root>
					<Card.Content>
						<form
							{...edit_form.enhance(async (form) => {
								if (await form.submit()) editing = false;
							})}
						>
							<input {...fields.agent_id.as('hidden', agent.id)} />
							<!-- The name is changed by clicking the title. -->
							<input {...fields.name.as('hidden', agent.name)} />
							<Field.Group>
								{#each
									fields.allIssues() ?? [] as issue, index (index)
								}
									<Alert.Root variant="destructive">
										<Alert.Description>
											{issue.message}
										</Alert.Description>
									</Alert.Root>
								{/each}
								<Field.Field>
									<Field.Label for="agent-instructions">
										{agents_copy.instructions}
									</Field.Label>
									<Textarea
										id="agent-instructions"
										rows={6}
										{...fields.instructions.as(
											'text',
											agent.instructions,
										)}
									/>
									<Field.Description>
										{agents_copy.instructions_description}
									</Field.Description>
								</Field.Field>
								<Field.Field>
									<Field.Label for="agent-task">
										{agents_copy.task}
									</Field.Label>
									<Textarea
										id="agent-task"
										rows={14}
										{...fields.task.as('text', agent.task)}
									/>
									<Field.Description>
										{agents_copy.task_description}
									</Field.Description>
								</Field.Field>
								<div class="flex items-center gap-3">
									<Button
										type="submit"
										disabled={edit_form.pending > 0}
									>
										{edit_form.pending > 0
											? agents_copy.saving
											: agents_copy.save}
									</Button>
									<Button
										type="button"
										variant="ghost"
										onclick={cancel}
									>
										{item_copy.cancel}
									</Button>
								</div>
							</Field.Group>
						</form>
					</Card.Content>
				</Card.Root>
			</div>
		{:else}
			<AgentText
				title={agents_copy.instructions}
				text={agent.instructions}
				onedit={can_edit ? () => (editing = true) : undefined}
			/>
			<AgentText
				title={agents_copy.task}
				text={agent.task}
				empty={item_copy.no_task}
				onedit={can_edit ? () => (editing = true) : undefined}
			/>
		{/if}
		<AgentEquipment
			agent_id={agent.id}
			equipment={agent.equipment}
			{can_edit}
		/>
	</div>

	<div class="grid min-w-0 gap-6">
		<ScheduleCard
			target={{ agent_id: agent.id }}
			{models}
			{can_edit}
		/>
		<Card.Root>
			<Card.Header>
				<Card.Title>{agents_copy.used_by}</Card.Title>
			</Card.Header>
			<Card.Content>
				{#if agent.workflows.length === 0}
					<p class="text-sm text-muted-foreground">
						{agents_copy.unused}
					</p>
				{:else}
					<ul class="divide-y rounded-lg border">
						{#each agent.workflows as workflow (workflow.id)}
							<li>
								<a
									href={`/workflows/${workflow.id}`}
									class="block px-4 py-3 text-sm font-medium hover:bg-accent"
								>
									{workflow.name}
								</a>
							</li>
						{/each}
					</ul>
				{/if}
			</Card.Content>
		</Card.Root>
	</div>
</div>

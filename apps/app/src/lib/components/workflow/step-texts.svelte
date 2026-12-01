<!-- A workflow's steps to read: what each does and which agent does it. -->
<script lang="ts">
	import LongText from '#lib/components/item/long-text.svelte';
	import { workflows_copy } from '#lib/messaging.js';
	import type { SavedWorkflowStep } from '@werkerai/domain';
	import * as Card from '@werkerai/ui/card';

	let { steps }: { steps: readonly SavedWorkflowStep[] } = $props();
</script>

<ol class="grid min-w-0 gap-6">
	{#each steps as step, index (index)}
		<li class="min-w-0">
			<Card.Root class="gap-3">
				<Card.Header>
					<Card.Title>{index + 1}. {step.name}</Card.Title>
					<Card.Description>
						<a
							class="underline-offset-4 hover:underline"
							href={`/agents/${step.agent_id}`}
						>
							{workflows_copy.step_agent(step.agent_name)}
						</a>
					</Card.Description>
				</Card.Header>
				<Card.Content class="grid grid-cols-1 gap-3">
					<LongText text={step.instructions} />
				</Card.Content>
			</Card.Root>
		</li>
	{/each}
</ol>

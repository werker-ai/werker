<script lang="ts">
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Dialog from '#lib/components/ui/dialog/index.js';
	import * as Field from '#lib/components/ui/field/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import { Textarea } from '#lib/components/ui/textarea/index.js';
	import { failure_message } from '#lib/failure-message.js';
	import { workflows_copy } from '#lib/messaging.js';
	import { create_agent } from '#lib/workflows.remote.js';

	/** Creates an agent from a name and instructions, then hands it on. */
	let {
		open = $bindable(),
		problem = $bindable(),
		oncreated,
	}: {
		open: boolean;
		/** Why creating failed, shown by the editor; cleared on a new try. */
		problem: string | null;
		oncreated: (
			agent: Awaited<ReturnType<typeof create_agent>>,
		) => void;
	} = $props();

	let new_agent = $state({ name: '', instructions: '' });

	async function create(event: SubmitEvent) {
		event.preventDefault();
		problem = null;

		try {
			const agent = await create_agent(new_agent);
			new_agent = { name: '', instructions: '' };
			open = false;
			oncreated(agent);
		} catch (failure) {
			problem = failure_message(failure);
		}
	}
</script>

<Dialog.Root bind:open>
	<Dialog.Content>
		<form class="grid gap-4" onsubmit={create}>
			<Dialog.Header>
				<Dialog.Title>{workflows_copy.new_agent}</Dialog.Title>
				<Dialog.Description>
					{workflows_copy.new_agent_description}
				</Dialog.Description>
			</Dialog.Header>
			<Field.Group>
				<Field.Field>
					<Field.Label for="new-agent-name">
						{workflows_copy.agent_name}
					</Field.Label>
					<Input id="new-agent-name" bind:value={new_agent.name} />
				</Field.Field>
				<Field.Field>
					<Field.Label for="new-agent-instructions">
						{workflows_copy.agent_instructions}
					</Field.Label>
					<Textarea
						id="new-agent-instructions"
						rows={5}
						bind:value={new_agent.instructions}
					/>
				</Field.Field>
			</Field.Group>
			<Dialog.Footer>
				<Button
					type="button"
					variant="ghost"
					onclick={() => (open = false)}
				>
					{workflows_copy.cancel}
				</Button>
				<Button
					type="submit"
					disabled={!new_agent.name.trim() ||
						!new_agent.instructions.trim() ||
						create_agent.pending > 0}
				>
					{create_agent.pending > 0
						? workflows_copy.creating_agent
						: workflows_copy.create_agent}
				</Button>
			</Dialog.Footer>
		</form>
	</Dialog.Content>
</Dialog.Root>

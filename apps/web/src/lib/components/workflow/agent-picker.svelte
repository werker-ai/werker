<script lang="ts">
	import * as Command from '#lib/components/ui/command/index.js';
	import { workflows_copy } from '#lib/messaging.js';
	import { agent_tone } from '#lib/workflow-canvas.js';
	import BotIcon from '@lucide/svelte/icons/bot';
	import PlusIcon from '@lucide/svelte/icons/plus';
	import type { AgentSummary } from '@werkerai/domain';

	/** Chooses the agent for a new step, or asks for a new agent. */
	let {
		open = $bindable(),
		agents,
		onpick,
		oncreate,
	}: {
		open: boolean;
		agents: readonly AgentSummary[];
		onpick: (agent: AgentSummary) => void;
		/** New agent was chosen; the picker has closed. */
		oncreate: () => void;
	} = $props();
</script>

<Command.Dialog
	bind:open
	title={workflows_copy.choose_agent}
	description={workflows_copy.choose_agent_description}
>
	<Command.Input placeholder={workflows_copy.search_agents} />
	<Command.List>
		<Command.Empty>{workflows_copy.no_agents}</Command.Empty>
		<Command.Group heading={workflows_copy.my_agents}>
			{#each agents as agent (agent.id)}
				<Command.Item
					value={`${agent.name} ${agent.id}`}
					onSelect={() => onpick(agent)}
				>
					<span
						class="flex size-6 shrink-0 items-center justify-center rounded-md {agent_tone(
							agent.name,
						)}"
					>
						<BotIcon class="size-3.5!" />
					</span>
					<span class="truncate">{agent.name}</span>
				</Command.Item>
			{/each}
		</Command.Group>
		<Command.Separator />
		<Command.Group forceMount>
			<Command.Item
				forceMount
				onSelect={() => {
					open = false;
					oncreate();
				}}
			>
				<PlusIcon />
				{workflows_copy.new_agent}
			</Command.Item>
		</Command.Group>
	</Command.List>
</Command.Dialog>

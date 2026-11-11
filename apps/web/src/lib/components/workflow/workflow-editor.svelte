<script lang="ts">
	import * as Alert from '#lib/components/ui/alert/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Command from '#lib/components/ui/command/index.js';
	import * as Dialog from '#lib/components/ui/dialog/index.js';
	import * as Field from '#lib/components/ui/field/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import * as Select from '#lib/components/ui/select/index.js';
	import { Textarea } from '#lib/components/ui/textarea/index.js';
	import { workflows_copy } from '#lib/messaging.js';
	import { agent_tone } from '#lib/workflow-canvas.js';
	import {
		create_agent,
		save_workflow,
	} from '#lib/workflows.remote.js';
	import ArrowDownIcon from '@lucide/svelte/icons/arrow-down';
	import ArrowUpIcon from '@lucide/svelte/icons/arrow-up';
	import BotIcon from '@lucide/svelte/icons/bot';
	import PlusIcon from '@lucide/svelte/icons/plus';
	import Trash2Icon from '@lucide/svelte/icons/trash-2';
	import type { AgentSummary, Workflow } from '@werkerai/domain';
	import type { Snippet } from 'svelte';
	import WorkflowCanvas from './workflow-canvas.svelte';

	type Props = {
		workflow: Workflow;
		agents: readonly AgentSummary[];
		/** The run controls, given whether there are unsaved changes. */
		run: Snippet<[boolean]>;
		/** On large screens, fill the parent's height (the builder). */
		fill?: boolean;
	};

	let { workflow, agents, run, fill = false }: Props = $props();

	type DraftStep = {
		key: string;
		name: string;
		agent_id: string;
		instructions: string;
	};

	const from_saved = (saved: Workflow) => ({
		name: saved.name,
		description: saved.description,
		steps: saved.steps.map((step): DraftStep => ({
			key: crypto.randomUUID(),
			name: step.name,
			agent_id: step.agent_id,
			instructions: step.instructions,
		})),
	});

	// The editor is keyed by workflow ID, so the draft starts from the
	// saved workflow once and is replaced only by discarding.
	// svelte-ignore state_referenced_locally
	let draft = $state(from_saved(workflow));
	let selected = $state<string | null>(null);
	let picking = $state(false);
	let creating = $state(false);
	let new_agent = $state({ name: '', instructions: '' });
	let problem = $state<string | null>(null);
	let saving = $state(false);

	const comparable = (value: {
		name: string;
		description: string;
		steps: readonly {
			name: string;
			agent_id: string;
			instructions: string;
		}[];
	}) =>
		JSON.stringify([
			value.name,
			value.description,
			value.steps.map((step) => [
				step.name,
				step.agent_id,
				step.instructions,
			]),
		]);

	const dirty = $derived(comparable(draft) !== comparable(workflow));

	const agent_names = $derived(
		new Map([
			...workflow.steps.map(
				(step) => [step.agent_id, step.agent_name] as const,
			),
			...agents.map((agent) => [agent.id, agent.name] as const),
		]),
	);

	const canvas_steps = $derived(
		draft.steps.map((step) => ({
			key: step.key,
			name: step.name || workflows_copy.step,
			agent_name: agent_names.get(step.agent_id) ?? null,
			instructions: step.instructions,
		})),
	);

	const selected_index = $derived(
		draft.steps.findIndex((step) => step.key === selected),
	);

	const current = $derived(draft.steps[selected_index]);

	function add_step(agent: { id: string; name: string }) {
		const step: DraftStep = {
			key: crypto.randomUUID(),
			name: agent.name,
			agent_id: agent.id,
			instructions: '',
		};

		draft.steps.push(step);
		selected = step.key;
		picking = false;
	}

	function move(offset: -1 | 1) {
		const from = selected_index;
		const to = from + offset;

		if (from < 0 || to < 0 || to >= draft.steps.length) return;
		const [step] = draft.steps.splice(from, 1);
		draft.steps.splice(to, 0, step!);
	}

	function remove() {
		if (selected_index < 0) return;
		draft.steps.splice(selected_index, 1);
		selected = null;
	}

	function message_of(failure: unknown) {
		const body = (failure as { body?: { message?: string } }).body;

		return body?.message ?? String(failure);
	}

	async function save() {
		saving = true;
		problem = null;

		try {
			await save_workflow({
				workflow_id: workflow.id,
				name: draft.name,
				description: draft.description,
				steps: draft.steps.map(
					({ name, agent_id, instructions }) => ({
						name,
						agent_id,
						instructions,
					}),
				),
			});
		} catch (failure) {
			problem = message_of(failure);
		} finally {
			saving = false;
		}
	}

	async function create_and_add(event: SubmitEvent) {
		event.preventDefault();
		problem = null;

		try {
			const agent = await create_agent(new_agent);
			new_agent = { name: '', instructions: '' };
			creating = false;
			add_step(agent);
		} catch (failure) {
			problem = message_of(failure);
		}
	}
</script>

<div class="flex flex-col gap-4 {fill ? 'lg:h-full lg:min-h-0' : ''}">
	<header class="flex flex-wrap items-start justify-between gap-4">
		<div class="grid min-w-0 flex-1 gap-1">
			<label class="sr-only" for="workflow-name">
				{workflows_copy.workflow_name}
			</label>
			<input
				id="workflow-name"
				class="-mx-1 w-full min-w-0 rounded-md bg-transparent px-1 text-2xl font-semibold tracking-tight outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
				bind:value={draft.name}
			/>
			<label class="sr-only" for="workflow-description">
				{workflows_copy.workflow_description}
			</label>
			<input
				id="workflow-description"
				class="-mx-1 w-full min-w-0 rounded-md bg-transparent px-1 text-sm text-muted-foreground outline-none placeholder:text-muted-foreground/60 focus-visible:ring-[3px] focus-visible:ring-ring/50"
				placeholder={workflows_copy.workflow_description}
				bind:value={draft.description}
			/>
		</div>
		<div class="flex flex-wrap items-center gap-2">
			{#if dirty}
				<span class="text-xs text-muted-foreground">
					{workflows_copy.unsaved}
				</span>
				<Button
					variant="ghost"
					size="sm"
					onclick={() => {
						draft = from_saved(workflow);
						selected = null;
						problem = null;
					}}
				>
					{workflows_copy.discard}
				</Button>
				<Button size="sm" disabled={saving} onclick={save}>
					{saving ? workflows_copy.saving : workflows_copy.save}
				</Button>
			{/if}
			{@render run(dirty)}
		</div>
	</header>

	{#if problem}
		<Alert.Root variant="destructive">
			<Alert.Description>{problem}</Alert.Description>
		</Alert.Root>
	{/if}

	<div
		class="grid gap-4 lg:grid-cols-[minmax(0,1fr)_22rem] {fill
			? 'lg:min-h-0 lg:flex-1'
			: ''}"
	>
		<div class="min-w-0 {fill ? 'lg:h-full' : ''}">
			<WorkflowCanvas
				title={draft.name || workflows_copy.untitled}
				steps={canvas_steps}
				editable
				{fill}
				{selected}
				onselect={(key) => (selected = key)}
				onadd={() => (picking = true)}
				onmove={(from, to) => {
					const [step] = draft.steps.splice(from, 1);
					draft.steps.splice(to, 0, step!);
				}}
			/>
		</div>

		<aside
			class="rounded-xl border bg-card p-4 text-card-foreground lg:overflow-y-auto"
		>
			{#if current}
				<Field.Group>
					<div class="flex items-center gap-2">
						<span
							class="flex size-7 items-center justify-center rounded-md {agent_tone(
								agent_names.get(current.agent_id) ?? null,
							)}"
						>
							<BotIcon class="size-4" />
						</span>
						<h2 class="text-sm font-medium">
							{workflows_copy.step_number(selected_index + 1)}
						</h2>
					</div>
					<Field.Field>
						<Field.Label for="step-name">
							{workflows_copy.step_name}
						</Field.Label>
						<Input id="step-name" bind:value={current.name} />
					</Field.Field>
					<Field.Field>
						<Field.Label for="step-agent">
							{workflows_copy.step_agent_label}
						</Field.Label>
						<Select.Root
							type="single"
							value={current.agent_id}
							onValueChange={(value) => (current.agent_id = value)}
						>
							<Select.Trigger id="step-agent" class="w-full">
								{agent_names.get(current.agent_id) ??
									workflows_copy.choose_agent}
							</Select.Trigger>
							<Select.Content>
								{#each agents as agent (agent.id)}
									<Select.Item value={agent.id} label={agent.name} />
								{/each}
							</Select.Content>
						</Select.Root>
						<a
							href={`/agents/${current.agent_id}`}
							class="text-xs text-muted-foreground underline-offset-4 hover:underline"
						>
							{workflows_copy.open_agent}
						</a>
					</Field.Field>
					<Field.Field>
						<Field.Label for="step-instructions">
							{workflows_copy.step_instructions}
						</Field.Label>
						<Textarea
							id="step-instructions"
							rows={7}
							bind:value={current.instructions}
						/>
						<Field.Description>
							{workflows_copy.step_instructions_description}
						</Field.Description>
					</Field.Field>
					<div class="flex flex-wrap gap-2">
						<Button
							variant="outline"
							size="sm"
							disabled={selected_index === 0}
							onclick={() => move(-1)}
						>
							<ArrowUpIcon />
							{workflows_copy.move_earlier}
						</Button>
						<Button
							variant="outline"
							size="sm"
							disabled={selected_index === draft.steps.length - 1}
							onclick={() => move(1)}
						>
							<ArrowDownIcon />
							{workflows_copy.move_later}
						</Button>
						<Button variant="ghost" size="sm" onclick={remove}>
							<Trash2Icon />
							{workflows_copy.remove_step}
						</Button>
					</div>
				</Field.Group>
			{:else}
				<p class="text-sm text-muted-foreground">
					{workflows_copy.step_hint}
				</p>
			{/if}
		</aside>
	</div>
</div>

<Command.Dialog
	bind:open={picking}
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
					onSelect={() => add_step(agent)}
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
					picking = false;
					creating = true;
				}}
			>
				<PlusIcon />
				{workflows_copy.new_agent}
			</Command.Item>
		</Command.Group>
	</Command.List>
</Command.Dialog>

<Dialog.Root bind:open={creating}>
	<Dialog.Content>
		<form class="grid gap-4" onsubmit={create_and_add}>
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
					onclick={() => (creating = false)}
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

<script lang="ts">
	import EditableTitle from '#lib/components/editable-title.svelte';
	import { failure_message } from '#lib/failure-message.js';
	import { workflows_copy } from '#lib/messaging.js';
	import { agent_tone } from '#lib/workflow/canvas.js';
	import {
		rename_workflow,
		save_workflow,
	} from '#lib/remote/workflows.remote.js';
	import ArrowDownIcon from '@lucide/svelte/icons/arrow-down';
	import ArrowUpIcon from '@lucide/svelte/icons/arrow-up';
	import BotIcon from '@lucide/svelte/icons/bot';
	import Trash2Icon from '@lucide/svelte/icons/trash-2';
	import type { AgentSummary, Workflow } from '@werkerai/domain';
	import { batch_limits } from '@werkerai/rules';
	import * as Alert from '@werkerai/ui/alert';
	import { Button } from '@werkerai/ui/button';
	import * as Field from '@werkerai/ui/field';
	import { Input } from '@werkerai/ui/input';
	import * as Select from '@werkerai/ui/select';
	import { Switch } from '@werkerai/ui/switch';
	import { Textarea } from '@werkerai/ui/textarea';
	import type { Snippet } from 'svelte';
	import AgentPicker from './agent-picker.svelte';
	import NewAgentDialog from './new-agent-dialog.svelte';
	import StepDecideField from './step-decide-field.svelte';
	import WorkflowCanvas from '../canvas/workflow-canvas.svelte';
	import {
		draft_changed,
		draft_from_saved,
		move_step,
		remove_step,
		save_payload,
		step_for,
	} from './workflow-draft.js';

	type Props = {
		workflow: Workflow;
		agents: readonly AgentSummary[];
		/** The run controls, given whether there are unsaved changes. */
		run: Snippet<[boolean]>;
		/** On large screens, fill the parent's height (the builder). */
		fill?: boolean;
	};

	let { workflow, agents, run, fill = false }: Props = $props();

	// The editor is keyed by workflow ID, so the draft starts from the
	// saved workflow once and is replaced only by discarding.
	// svelte-ignore state_referenced_locally
	let draft = $state(draft_from_saved(workflow));
	let selected = $state<string | null>(null);
	let picking = $state(false);
	let creating = $state(false);
	let problem = $state<string | null>(null);
	let saving = $state(false);

	const dirty = $derived(draft_changed(draft, workflow));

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
		const step = step_for(agent);

		draft.steps.push(step);
		selected = step.key;
		picking = false;
	}

	function move(offset: -1 | 1) {
		draft.steps = move_step(
			draft.steps,
			selected_index,
			selected_index + offset,
		);
	}

	function remove() {
		if (selected_index < 0) return;
		draft.steps = remove_step(draft.steps, selected_index);
		selected = null;
	}

	/** Saves the name and description alone; other edits stay in the draft. */
	async function rename(next: { name: string; description: string }) {
		problem = null;

		try {
			await rename_workflow({ workflow_id: workflow.id, ...next });
			draft.name = next.name;
			draft.description = next.description;
		} catch (failure) {
			problem = failure_message(failure);
		}
	}

	async function save() {
		saving = true;
		problem = null;

		try {
			await save_workflow(save_payload(workflow.id, draft));
		} catch (failure) {
			problem = failure_message(failure);
		} finally {
			saving = false;
		}
	}
</script>

<div
	class="flex flex-col gap-4 {fill ? 'lg:h-full lg:min-h-0' : ''}"
	data-submit-scope
>
	<header class="flex flex-wrap items-start justify-between gap-4">
		<div class="grid max-w-3xl min-w-0 flex-1 gap-1">
			<EditableTitle
				value={workflow.name}
				label={workflows_copy.workflow_name}
				required
				class="text-2xl font-semibold tracking-tight"
				save={(name) =>
					rename({ name, description: workflow.description })
				}
			/>
			<EditableTitle
				value={workflow.description}
				label={workflows_copy.workflow_description}
				placeholder={workflows_copy.workflow_description}
				class="line-clamp-1 text-sm text-muted-foreground"
				save={(description) =>
					rename({ name: workflow.name, description })
				}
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
						draft = draft_from_saved(workflow);
						selected = null;
						problem = null;
					}}
				>
					{workflows_copy.discard}
				</Button>
				<Button
					size="sm"
					disabled={saving}
					onclick={save}
					data-submit
				>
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
					draft.steps = move_step(draft.steps, from, to);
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
							{current.for_each === null
								? workflows_copy.step_instructions_description
								: workflows_copy.step_instructions_for_each}
						</Field.Description>
					</Field.Field>
					<Field.Field>
						<label class="flex items-center gap-3 text-sm">
							<Switch
								checked={current.for_each !== null}
								onCheckedChange={(on) =>
									(current.for_each = on
										? batch_limits.concurrency.default
										: null)
								}
							/>
							{workflows_copy.for_each}
						</label>
						<Field.Description>
							{workflows_copy.for_each_description}
						</Field.Description>
						{#if current.for_each !== null}
							<Field.Label for="step-for-each">
								{workflows_copy.for_each_concurrency}
							</Field.Label>
							<Input
								id="step-for-each"
								type="number"
								class="w-24"
								min={batch_limits.concurrency.min}
								max={batch_limits.concurrency.max}
								bind:value={current.for_each}
							/>
						{/if}
					</Field.Field>
					<StepDecideField bind:decide={current.decide} />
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

<AgentPicker
	bind:open={picking}
	{agents}
	onpick={add_step}
	oncreate={() => (creating = true)}
/>

<NewAgentDialog
	bind:open={creating}
	bind:problem
	oncreated={add_step}
/>

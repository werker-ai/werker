<script lang="ts">
	import EditableTitle from '#lib/components/editable-title.svelte';
	import Hint from '#lib/components/hint.svelte';
	import HistorySheet from '#lib/components/history/history-sheet.svelte';
	import Markdown from '#lib/components/markdown/markdown.svelte';
	import WorkBreakdown from '#lib/components/metrics/work-breakdown.svelte';
	import WorkMetrics from '#lib/components/metrics/work-metrics.svelte';
	import PageHeader from '#lib/components/page-header.svelte';
	import RunStatusBadge from '#lib/components/run-status-badge.svelte';
	import ScheduleCard from '#lib/components/schedule/schedule-card.svelte';
	import RunWorkflowForm from '#lib/components/workflow/run-workflow-form.svelte';
	import { parse_time } from '#lib/duration.js';
	import {
		agents_copy,
		equipment_copy,
		product,
	} from '#lib/messaging.js';
	import { get_run_models } from '#lib/runs.remote.js';
	import {
		discard_equipment,
		get_agent,
		rename_agent,
		update_agent,
	} from '#lib/workflows.remote.js';
	import { page } from '$app/state';
	import * as Alert from '@werkerai/ui/alert';
	import { Button } from '@werkerai/ui/button';
	import * as Card from '@werkerai/ui/card';
	import * as Field from '@werkerai/ui/field';
	import { Textarea } from '@werkerai/ui/textarea';
	import { toast } from 'svelte-sonner';

	const [agent, models] = $derived(
		await Promise.all([
			get_agent(page.params.id ?? ''),
			get_run_models(),
		]),
	);

	// Keep edits and validation local to this agent, including on navigation.
	const edit_form = $derived(update_agent.for(agent.id));
	const fields = $derived(edit_form.fields);

	const dirty = $derived(
		(fields.instructions.value() ?? agent.instructions).trim() !==
			agent.instructions ||
			(fields.task.value() ?? agent.task).trim() !== agent.task,
	);

	async function rename(name: string) {
		try {
			await rename_agent({ agent_id: agent.id, name });
		} catch (error) {
			toast.error(
				error instanceof Error ? error.message : String(error),
			);
		}
	}

	let discarding = $state(false);
	let discard_failure = $state('');

	async function discard() {
		discarding = true;
		discard_failure = '';

		try {
			await discard_equipment(agent.id);
		} catch (error) {
			discard_failure =
				error instanceof Error ? error.message : String(error);
		} finally {
			discarding = false;
		}
	}

	const date_time = (value: string) =>
		new Date(parse_time(value)).toLocaleString(undefined, {
			dateStyle: 'medium',
			timeStyle: 'short',
		});
</script>

<svelte:head>
	<title>{agent.name} | {product.name}</title>
</svelte:head>

<div class="flex w-full min-w-0 flex-col gap-6 p-4 md:p-6">
	<PageHeader
		title={agent.name}
		description={agents_copy.description}
	>
		{#snippet edit_title()}
			<EditableTitle
				value={agent.name}
				label={agents_copy.rename}
				editable={page.data.edit_permissions.agent}
				required
				save={rename}
			/>
		{/snippet}
		{#snippet actions()}
			<div class="flex flex-wrap items-center gap-2">
				<HistorySheet
					type="agent"
					id={agent.id}
					can_restore={page.data.edit_permissions.agent}
				/>
				{#if page.data.run_permissions.run_agent}
					<RunWorkflowForm
						agent_id={agent.id}
						{models}
						step_count={1}
						{dirty}
					/>
				{/if}
			</div>
		{/snippet}
	</PageHeader>

	<WorkMetrics scope={{ kind: 'agent', id: agent.id }} />

	<WorkBreakdown scope={{ kind: 'agent', id: agent.id }} />

	<Card.Root>
		<Card.Content>
			<!-- Keyed so the fields start from the saved agent again when
			     another agent opens. -->
			{#key agent.id}
				<form
					{...edit_form.enhance(async (form) => {
						await form.submit();
					})}
				>
					<input {...fields.agent_id.as('hidden', agent.id)} />
					<!-- The name is changed by clicking the title. -->
					<input {...fields.name.as('hidden', agent.name)} />
					<Field.Group>
						{#each fields.allIssues() ?? [] as issue, index (index)}
							<Alert.Root variant="destructive">
								<Alert.Description>{issue.message}</Alert.Description>
							</Alert.Root>
						{/each}
						<div class="grid gap-6 xl:grid-cols-2">
							<Field.Field>
								<Field.Label for="agent-instructions">
									{agents_copy.instructions}
								</Field.Label>
								<Textarea
									id="agent-instructions"
									rows={8}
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
									rows={4}
									class="xl:min-h-lh xl:flex-1"
									{...fields.task.as('text', agent.task)}
								/>
								<Field.Description>
									{agents_copy.task_description}
								</Field.Description>
							</Field.Field>
						</div>
						<div class="flex items-center gap-3">
							<Button type="submit" disabled={edit_form.pending > 0}>
								{edit_form.pending > 0
									? agents_copy.saving
									: agents_copy.save}
							</Button>
						</div>
					</Field.Group>
				</form>
			{/key}
		</Card.Content>
	</Card.Root>

	<Card.Root>
		<Card.Header>
			<Card.Title>{equipment_copy.title}</Card.Title>
			<Card.Description>{equipment_copy.description}</Card.Description
			>
			{#if agent.equipment && page.data.edit_permissions.agent}
				<Card.Action>
					<Hint text={equipment_copy.discard_note}>
						{#snippet child(props)}
							<Button
								{...props}
								variant="outline"
								size="sm"
								disabled={discarding}
								onclick={(event) => {
									props.onclick?.(event);
									void discard();
								}}
							>
								{discarding
									? equipment_copy.discarding
									: equipment_copy.discard}
							</Button>
						{/snippet}
					</Hint>
				</Card.Action>
			{/if}
		</Card.Header>
		<Card.Content class="grid gap-3">
			{#if discard_failure}
				<Alert.Root variant="destructive">
					<Alert.Description>{discard_failure}</Alert.Description>
				</Alert.Root>
			{/if}
			{#if agent.equipment}
				<div class="rounded-lg border p-4">
					<Markdown text={agent.equipment.procedure} files={[]} />
				</div>
				<p class="text-xs text-muted-foreground">
					{equipment_copy.from_run}
					{date_time(
						agent.equipment.created_at,
					)}{#if agent.equipment.source_run_id},
						<a
							class="underline-offset-4 hover:underline"
							href="/runs/{agent.equipment.source_run_id}"
							>{equipment_copy.source_run}</a
						>{/if}
				</p>
			{:else}
				<p class="text-sm text-muted-foreground">
					{equipment_copy.empty}
				</p>
			{/if}
		</Card.Content>
	</Card.Root>

	<ScheduleCard
		target={{ agent_id: agent.id }}
		{models}
		can_edit={page.data.edit_permissions.agent}
	/>

	<div class="grid items-start gap-6 xl:grid-cols-2">
		<Card.Root>
			<Card.Header>
				<Card.Title>{agents_copy.recent_runs}</Card.Title>
			</Card.Header>
			<Card.Content>
				{#if agent.runs.length === 0}
					<p class="text-sm text-muted-foreground">
						{agents_copy.no_runs}
					</p>
				{:else}
					<ul class="divide-y rounded-lg border">
						{#each agent.runs as run (run.id)}
							<li>
								<a
									href={`/runs/${run.id}`}
									class="flex items-center gap-3 px-4 py-3 text-sm hover:bg-accent"
								>
									<RunStatusBadge status={run.status} />
									<span class="truncate text-muted-foreground">
										{run.instructions}
									</span>
								</a>
							</li>
						{/each}
					</ul>
				{/if}
			</Card.Content>
		</Card.Root>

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

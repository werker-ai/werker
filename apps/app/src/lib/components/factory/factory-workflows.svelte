<!-- The workflows a factory can use, and when one is required. The
     requirement belongs to the attachment, so the same workflow can be
     attached to another factory on different terms. -->
<script lang="ts">
	import {
		offered_workflows,
		picker_query,
	} from '#lib/factory/attachable.js';
	import { slide_open } from '#lib/motion.js';
	import { factory_workflows_copy } from '#lib/messaging.js';
	import {
		attach_factory_workflow,
		detach_factory_workflow,
		get_attachable_workflows,
		get_factory_workflows,
	} from '#lib/remote/factories.remote.js';
	import { Badge } from '@werkerai/ui/badge';
	import { Button } from '@werkerai/ui/button';
	import * as Card from '@werkerai/ui/card';
	import * as Field from '@werkerai/ui/field';
	import { Input } from '@werkerai/ui/input';
	import * as Select from '@werkerai/ui/select';
	import { first_page, type ListQuery } from '@werkerai/domain';
	import { toast } from 'svelte-sonner';

	let {
		factory_id,
		can_edit,
	}: {
		factory_id: string;
		can_edit: boolean;
	} = $props();

	const attachments = $derived(
		await get_factory_workflows(factory_id),
	);

	// The saved workflows are searched and paged where they are stored,
	// so a search finds a workflow on any page, not only the first.
	let saved_query = $state<ListQuery>(first_page);
	const saved = $derived(await get_attachable_workflows(saved_query));

	let adding = $state(false);
	let workflow_id = $state('');
	let requirement = $state<'available' | 'required'>('available');
	let kind_of_work = $state('');
	let applies_when = $state('');
	let pending = $state(false);
	let failure = $state('');

	// A workflow already attached keeps its terms; choosing another
	// resets the form.
	const options = $derived(
		offered_workflows(saved.rows, attachments),
	);

	const requirement_label = $derived(
		factory_workflows_copy.requirement_options[requirement],
	);

	async function attach() {
		if (!workflow_id) {
			failure = factory_workflows_copy.choose_workflow;

			return;
		}

		if (requirement === 'required' && kind_of_work.trim() === '') {
			failure = factory_workflows_copy.kind_required;

			return;
		}

		pending = true;
		failure = '';

		try {
			await attach_factory_workflow({
				factory_id,
				workflow_id,
				requirement,
				kind_of_work,
				applies_when,
			});
			toast.success(factory_workflows_copy.attached);
			adding = false;
			workflow_id = '';
			requirement = 'available';
			kind_of_work = '';
			applies_when = '';
		} catch (error) {
			failure =
				error instanceof Error
					? error.message
					: factory_workflows_copy.failed;
		} finally {
			pending = false;
		}
	}

	async function detach(attachment_id: string) {
		pending = true;
		failure = '';

		try {
			await detach_factory_workflow({ factory_id, attachment_id });
			toast.success(factory_workflows_copy.detached);
		} catch (error) {
			failure =
				error instanceof Error
					? error.message
					: factory_workflows_copy.failed;
		} finally {
			pending = false;
		}
	}
</script>

<Card.Root>
	<Card.Header>
		<Card.Title>{factory_workflows_copy.section}</Card.Title>
		<Card.Description>{factory_workflows_copy.hint}</Card.Description>
		{#if can_edit}
			<Card.Action>
				<Button
					variant="outline"
					size="sm"
					disabled={pending}
					onclick={() => (adding = !adding)}
				>
					{factory_workflows_copy.attach}
				</Button>
			</Card.Action>
		{/if}
	</Card.Header>
	<Card.Content class="grid gap-4">
		{#if failure}
			<p class="text-sm text-destructive" role="alert">{failure}</p>
		{/if}

		{#if attachments.length === 0}
			<div class="grid gap-1">
				<p class="text-sm text-muted-foreground">
					{factory_workflows_copy.empty}
				</p>
				<p class="text-xs text-muted-foreground">
					{factory_workflows_copy.empty_hint}
				</p>
			</div>
		{:else}
			<ul class="divide-y rounded-lg border">
				{#each attachments as attachment (attachment.id)}
					<li
						class="grid gap-1 px-4 py-3 text-sm"
						data-workflow={attachment.workflow_id}
					>
						<span class="flex flex-wrap items-center gap-2">
							<span class="font-medium">
								{attachment.workflow_name}
							</span>
							{#if attachment.requirement === 'required'}
								<Badge>
									{factory_workflows_copy.required_line(
										attachment.kind_of_work,
									)}
								</Badge>
							{:else}
								<Badge variant="secondary">
									{factory_workflows_copy.available_line}
								</Badge>
							{/if}
						</span>
						{#if attachment.applies_when}
							<span class="text-muted-foreground">
								{factory_workflows_copy.applies_line(
									attachment.applies_when,
								)}
							</span>
						{/if}
						{#if can_edit}
							<Button
								variant="ghost"
								size="sm"
								class="justify-self-start"
								disabled={pending}
								onclick={() => detach(attachment.id)}
							>
								{factory_workflows_copy.detach}
							</Button>
						{/if}
					</li>
				{/each}
			</ul>
		{/if}

		{#if can_edit && adding}
			<form
				in:slide_open
				class="grid gap-3 rounded-lg border p-4"
				onsubmit={(event) => {
					event.preventDefault();
					void attach();
				}}
			>
				<Field.Field>
					<Field.Label for="attach-workflow-search">
						{factory_workflows_copy.search_workflows}
					</Field.Label>
					<Input
						id="attach-workflow-search"
						value={saved_query.search}
						oninput={(event) =>
							(saved_query = picker_query(
								saved_query,
								event.currentTarget.value,
							))}
						placeholder={factory_workflows_copy.search_workflows}
					/>
					{#if saved.rows.length === 0}
						<p class="text-xs text-muted-foreground" in:slide_open>
							{factory_workflows_copy.no_workflows}
						</p>
					{:else}
						<Select.Root type="single" bind:value={workflow_id}>
							<Select.Trigger
								aria-label={factory_workflows_copy.workflow}
							>
								{options.find((option) => option.id === workflow_id)
									?.name ?? factory_workflows_copy.choose_workflow}
							</Select.Trigger>
							<Select.Content>
								{#each options as option (option.id)}
									<Select.Item
										value={option.id}
										label={option.name}
									/>
								{/each}
							</Select.Content>
						</Select.Root>
						{#if options.length === 0}
							<p class="text-xs text-muted-foreground" in:slide_open>
								{factory_workflows_copy.all_attached}
							</p>
						{/if}
					{/if}
				</Field.Field>

				<Field.Field>
					<Field.Label for="attach-requirement">
						{factory_workflows_copy.requirement}
					</Field.Label>
					<Select.Root type="single" bind:value={requirement}>
						<Select.Trigger
							aria-label={factory_workflows_copy.requirement}
						>
							{requirement_label}
						</Select.Trigger>
						<Select.Content>
							<Select.Item
								value="available"
								label={factory_workflows_copy.requirement_options
									.available}
							/>
							<Select.Item
								value="required"
								label={factory_workflows_copy.requirement_options
									.required}
							/>
						</Select.Content>
					</Select.Root>
				</Field.Field>

				{#if requirement === 'required'}
					<Field.Field>
						<Field.Label for="attach-kind">
							{factory_workflows_copy.kind_of_work}
						</Field.Label>
						<Input
							id="attach-kind"
							bind:value={kind_of_work}
							placeholder={factory_workflows_copy.kind_of_work_placeholder}
						/>
						<Field.Description>
							{factory_workflows_copy.kind_of_work_hint}
						</Field.Description>
					</Field.Field>
				{/if}

				<Field.Field>
					<Field.Label for="attach-when">
						{factory_workflows_copy.applies_when}
					</Field.Label>
					<Input
						id="attach-when"
						bind:value={applies_when}
						placeholder={factory_workflows_copy.applies_when_placeholder}
					/>
					<Field.Description>
						{factory_workflows_copy.applies_when_hint}
					</Field.Description>
				</Field.Field>

				<div class="flex gap-2">
					<Button type="submit" size="sm" disabled={pending}>
						{factory_workflows_copy.attach}
					</Button>
					<Button
						type="button"
						variant="ghost"
						size="sm"
						disabled={pending}
						onclick={() => (adding = false)}
					>
						Cancel
					</Button>
				</div>
			</form>
		{/if}
	</Card.Content>
</Card.Root>

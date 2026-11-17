<script lang="ts">
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Card from '#lib/components/ui/card/index.js';
	import { Checkbox } from '#lib/components/ui/checkbox/index.js';
	import * as Field from '#lib/components/ui/field/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import * as Select from '#lib/components/ui/select/index.js';
	import { Textarea } from '#lib/components/ui/textarea/index.js';
	import { factories_copy } from '#lib/messaging.js';

	type Option = { id: string; name: string };

	type Member = {
		key: number;
		agent_id: string;
		model_id: string;
		responsibilities: string;
		shell: boolean;
		classify: boolean;
	};

	type FactoryDraft = {
		name: string;
		description: string;
		members: {
			agent_id: string;
			model_id: string;
			responsibilities: string;
			role: 'lead' | 'member';
			allowed_tools: ('shell' | 'classify')[];
		}[];
	};

	let {
		agents,
		models,
		create,
	}: {
		agents: Option[];
		models: Option[];
		create: (input: FactoryDraft) => Promise<void>;
	} = $props();

	let name = $state('');
	let description = $state('');
	let next_key = 2;

	let members = $state<Member[]>([
		{
			key: 0,
			agent_id: 'preset:lead',
			model_id: '',
			responsibilities: '',
			shell: false,
			classify: false,
		},
		{
			key: 1,
			agent_id: 'preset:member',
			model_id: '',
			responsibilities: '',
			shell: false,
			classify: false,
		},
	]);

	let pending = $state(false);
	let failure = $state('');

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		failure = '';

		if (
			!name.trim() ||
			members.some(
				(member) =>
					!member.agent_id ||
					!member.model_id ||
					!member.responsibilities.trim(),
			)
		) {
			failure = factories_copy.required;

			return;
		}

		pending = true;

		try {
			await create({
				name: name.trim(),
				description: description.trim(),
				members: members.map(
					(
						{ agent_id, model_id, responsibilities, shell, classify },
						index,
					) => ({
						agent_id,
						model_id,
						responsibilities: responsibilities.trim(),
						role: index === 0 ? 'lead' : 'member',
						allowed_tools: [
							...(shell ? ['shell' as const] : []),
							...(classify ? ['classify' as const] : []),
						],
					}),
				),
			});
		} catch (error) {
			failure =
				error instanceof Error ? error.message : String(error);
		} finally {
			pending = false;
		}
	}
</script>

<form onsubmit={submit} novalidate class="flex flex-col gap-4">
	<p class="text-sm text-muted-foreground">
		{factories_copy.clone_notice}
	</p>
	{#if failure}
		<p role="alert" class="text-sm text-destructive">
			{failure}
		</p>
	{/if}
	<Field.Field>
		<Field.Label for="factory-name">
			{factories_copy.name}
		</Field.Label>
		<Input id="factory-name" bind:value={name} />
	</Field.Field>
	<Field.Field>
		<Field.Label for="factory-description">
			{factories_copy.description}
		</Field.Label>
		<Textarea id="factory-description" bind:value={description} />
	</Field.Field>
	{#each members as member, index (member.key)}
		<Card.Root>
			<Card.Header>
				<Card.Title>
					{index === 0
						? factories_copy.lead
						: factories_copy.member_number(index)}
				</Card.Title>
			</Card.Header>
			<Card.Content class="flex flex-col gap-4">
				<Field.Field>
					<Field.Label>{factories_copy.template}</Field.Label>
					<Select.Root type="single" bind:value={member.agent_id}>
						<Select.Trigger
							aria-label={`${index === 0 ? factories_copy.lead : factories_copy.member_number(index)}: ${factories_copy.template}`}
						>
							{#if member.agent_id === 'preset:lead'}
								{factories_copy.lead_preset}
							{:else if member.agent_id === 'preset:member'}
								{factories_copy.member_preset}
							{:else}
								{agents.find((agent) => agent.id === member.agent_id)
									?.name ?? factories_copy.choose_template}
							{/if}
						</Select.Trigger>
						<Select.Content>
							<Select.Item
								value={index === 0 ? 'preset:lead' : 'preset:member'}
								label={index === 0
									? factories_copy.lead_preset
									: factories_copy.member_preset}
							/>
							{#each agents as agent (agent.id)}
								<Select.Item value={agent.id} label={agent.name} />
							{/each}
						</Select.Content>
					</Select.Root>
				</Field.Field>
				<Field.Field>
					<Field.Label>{factories_copy.model}</Field.Label>
					<Select.Root type="single" bind:value={member.model_id}>
						<Select.Trigger
							aria-label={`${index === 0 ? factories_copy.lead : factories_copy.member_number(index)}: ${factories_copy.model}`}
						>
							{models.find((model) => model.id === member.model_id)
								?.name ?? factories_copy.choose_model}
						</Select.Trigger>
						<Select.Content>
							{#each models as model (model.id)}
								<Select.Item value={model.id} label={model.name} />
							{/each}
						</Select.Content>
					</Select.Root>
				</Field.Field>
				<Field.Field>
					<Field.Label for={`responsibilities-${member.key}`}>
						{factories_copy.responsibilities}
					</Field.Label>
					<Textarea
						id={`responsibilities-${member.key}`}
						bind:value={member.responsibilities}
					/>
				</Field.Field>
				<fieldset class="grid gap-2">
					<legend>{factories_copy.allowed_tools}</legend>
					<p class="text-sm text-muted-foreground">
						{factories_copy.tools_notice}
					</p>
					<div class="flex items-center gap-2">
						<Checkbox
							id={`shell-${member.key}`}
							bind:checked={member.shell}
						/>
						<label for={`shell-${member.key}`}>
							{factories_copy.shell}
						</label>
					</div>
					<div class="flex items-center gap-2">
						<Checkbox
							id={`classify-${member.key}`}
							bind:checked={member.classify}
						/>
						<label for={`classify-${member.key}`}>
							{factories_copy.classify}
						</label>
					</div>
				</fieldset>
				{#if index > 1}
					<Button
						type="button"
						variant="outline"
						onclick={() =>
							(members = members.filter(
								(item) => item.key !== member.key,
							))}
					>
						{factories_copy.remove_member}
					</Button>
				{/if}
			</Card.Content>
		</Card.Root>
	{/each}
	<Button
		type="button"
		variant="outline"
		onclick={() =>
			members.push({
				key: next_key++,
				agent_id: 'preset:member',
				model_id: '',
				responsibilities: '',
				shell: false,
				classify: false,
			})}>{factories_copy.add_member}</Button
	>
	<Button type="submit" disabled={pending}>
		{pending ? factories_copy.creating : factories_copy.create}
	</Button>
</form>

<script lang="ts">
	import * as AlertDialog from '#lib/components/ui/alert-dialog/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Dialog from '#lib/components/ui/dialog/index.js';
	import * as Field from '#lib/components/ui/field/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import { Textarea } from '#lib/components/ui/textarea/index.js';
	import {
		factories_copy,
		factory_starters_copy,
	} from '#lib/messaging.js';
	import type { FactoryStarter } from '@werkerai/domain';

	type Starter = Pick<
		FactoryStarter,
		'id' | 'name' | 'description' | 'members'
	>;

	let {
		starters,
		editable,
		rename,
		remove,
	}: {
		starters: readonly Starter[];
		editable: boolean;
		rename: (input: {
			starter_id: string;
			name: string;
			description: string;
		}) => Promise<void>;
		remove: (starter_id: string) => Promise<void>;
	} = $props();

	const id = $props.id();
	let renaming = $state<Starter>();
	let removing = $state<Starter>();
	let name = $state('');
	let description = $state('');
	let pending = $state(false);
	let failure = $state('');

	function start_rename(starter: Starter) {
		name = starter.name;
		description = starter.description;
		failure = '';
		renaming = starter;
	}

	async function submit(event: SubmitEvent) {
		event.preventDefault();

		if (!renaming || !name.trim()) return;

		pending = true;
		failure = '';

		try {
			await rename({
				starter_id: renaming.id,
				name: name.trim(),
				description: description.trim(),
			});
			renaming = undefined;
		} catch (error) {
			failure =
				error instanceof Error ? error.message : String(error);
		} finally {
			pending = false;
		}
	}
</script>

{#if starters.length === 0}
	<p class="text-sm text-muted-foreground">
		{factory_starters_copy.empty}
	</p>
{:else}
	<ul
		class="divide-y rounded-xl border bg-card"
		aria-label={factory_starters_copy.list_label}
	>
		{#each starters as starter (starter.id)}
			<li class="flex flex-wrap items-start gap-x-4 gap-y-2 p-4">
				<div class="grid min-w-0 flex-1 gap-1 text-sm">
					<span class="truncate font-medium">{starter.name}</span>
					{#if starter.description}
						<span class="line-clamp-2 text-muted-foreground">
							{starter.description}
						</span>
					{/if}
					<span class="text-muted-foreground">
						{factories_copy.team_summary(starter.members.length - 1)}:
						{starter.members.map((member) => member.name).join(', ')}
					</span>
				</div>
				{#if editable}
					<div class="flex shrink-0 gap-1">
						<Button
							type="button"
							variant="ghost"
							size="sm"
							aria-label={`${factory_starters_copy.rename}: ${starter.name}`}
							onclick={() => start_rename(starter)}
						>
							{factory_starters_copy.rename}
						</Button>
						<Button
							type="button"
							variant="ghost"
							size="sm"
							class="text-muted-foreground"
							aria-label={`${factory_starters_copy.remove}: ${starter.name}`}
							onclick={() => (removing = starter)}
						>
							{factory_starters_copy.remove}
						</Button>
					</div>
				{/if}
			</li>
		{/each}
	</ul>
{/if}

<Dialog.Root
	bind:open={
		() => renaming !== undefined,
		(open) => {
			if (!open) renaming = undefined;
		}
	}
>
	<Dialog.Content class="sm:max-w-md">
		<Dialog.Header>
			<Dialog.Title>
				{factory_starters_copy.rename_title}
			</Dialog.Title>
			<Dialog.Description>
				{factory_starters_copy.rename_description}
			</Dialog.Description>
		</Dialog.Header>
		<form onsubmit={submit} novalidate class="grid gap-4">
			<Field.Field>
				<Field.Label for="{id}-name">
					{factory_starters_copy.name}
				</Field.Label>
				<Input id="{id}-name" autocomplete="off" bind:value={name} />
			</Field.Field>
			<Field.Field>
				<Field.Label for="{id}-about">
					{factory_starters_copy.about}
				</Field.Label>
				<Textarea
					id="{id}-about"
					class="min-h-20 text-sm"
					bind:value={description}
				/>
			</Field.Field>
			{#if failure}
				<p role="alert" class="text-sm text-destructive">{failure}</p>
			{/if}
			<Dialog.Footer>
				<Button
					type="button"
					variant="outline"
					onclick={() => (renaming = undefined)}
				>
					{factory_starters_copy.cancel}
				</Button>
				<Button type="submit" disabled={pending || !name.trim()}>
					{factory_starters_copy.save}
				</Button>
			</Dialog.Footer>
		</form>
	</Dialog.Content>
</Dialog.Root>

<AlertDialog.Root
	bind:open={
		() => removing !== undefined,
		(open) => {
			if (!open) removing = undefined;
		}
	}
>
	<AlertDialog.Content>
		<AlertDialog.Header>
			<AlertDialog.Title>
				{factory_starters_copy.remove_title(removing?.name ?? '')}
			</AlertDialog.Title>
			<AlertDialog.Description>
				{factory_starters_copy.remove_description}
			</AlertDialog.Description>
		</AlertDialog.Header>
		<AlertDialog.Footer>
			<AlertDialog.Cancel>
				{factory_starters_copy.cancel}
			</AlertDialog.Cancel>
			<AlertDialog.Action
				onclick={() => {
					if (removing) void remove(removing.id);
					removing = undefined;
				}}
			>
				{#snippet child({ props })}
					<!-- Without the action's default-button classes. -->
					{@const { class: _default_look, ...action } = props}
					<Button {...action} variant="destructive">
						{factory_starters_copy.remove}
					</Button>
				{/snippet}
			</AlertDialog.Action>
		</AlertDialog.Footer>
	</AlertDialog.Content>
</AlertDialog.Root>

<!-- "New team": names a team built by hand and opens its page, where members are added, removed and changed. It starts as a lead and one specialist copied from the default team. -->
<script lang="ts">
	import { create_starter } from '#lib/remote/factory-starters.remote.js';
	import { teams_copy as copy } from '#lib/messaging.js';
	import { goto } from '$app/navigation';
	import PlusIcon from '@lucide/svelte/icons/plus';
	import { Button } from '@werkerai/ui/button';
	import * as Dialog from '@werkerai/ui/dialog';
	import * as Field from '@werkerai/ui/field';
	import { Input } from '@werkerai/ui/input';
	import { Textarea } from '@werkerai/ui/textarea';
	import { toast } from 'svelte-sonner';

	const id = $props.id();
	let open = $state(false);
	let name = $state('');
	let description = $state('');
	let pending = $state(false);
	let failure = $state('');

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		failure = '';
		pending = true;

		try {
			const created = await create_starter({ name, description });

			toast.success(copy.created(created.name));
			open = false;
			await goto(
				`/factories/teams/${encodeURIComponent(created.id)}`,
			);
		} catch (error) {
			failure =
				error instanceof Error ? error.message : String(error);
		} finally {
			pending = false;
		}
	}
</script>

<Dialog.Root bind:open>
	<Dialog.Trigger>
		{#snippet child({ props })}
			<Button {...props} size="sm">
				<PlusIcon />{copy.new_team}
			</Button>
		{/snippet}
	</Dialog.Trigger>
	<Dialog.Content>
		<Dialog.Header>
			<Dialog.Title>{copy.new_team_title}</Dialog.Title>
			<Dialog.Description>
				{copy.new_team_description}
			</Dialog.Description>
		</Dialog.Header>
		<form
			onsubmit={submit}
			novalidate
			class="grid min-w-0 gap-4 text-sm"
		>
			{#if failure}
				<p role="alert" class="text-destructive">{failure}</p>
			{/if}
			<Field.Field>
				<Field.Label for="{id}-name">{copy.name}</Field.Label>
				<Input
					id="{id}-name"
					autocomplete="off"
					placeholder={copy.name_placeholder}
					bind:value={name}
				/>
			</Field.Field>
			<Field.Field>
				<Field.Label for="{id}-purpose">{copy.purpose}</Field.Label>
				<Textarea
					id="{id}-purpose"
					class="field-sizing-content max-h-48 min-h-16"
					placeholder={copy.purpose_placeholder}
					bind:value={description}
				/>
			</Field.Field>
			<Dialog.Footer>
				<Button
					type="button"
					variant="ghost"
					onclick={() => (open = false)}
				>
					{copy.cancel}
				</Button>
				<Button type="submit" disabled={pending || !name.trim()}>
					{pending ? copy.creating : copy.create}
				</Button>
			</Dialog.Footer>
		</form>
	</Dialog.Content>
</Dialog.Root>

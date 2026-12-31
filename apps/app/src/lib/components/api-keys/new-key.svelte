<!-- The dialog that makes an API key, then shows it the only time it is shown. -->
<script lang="ts">
	import { create_api_key } from '#lib/remote/api-keys.remote.js';
	import CopyButton from '#lib/components/copy-button.svelte';
	import { failure_message } from '#lib/failure-message.js';
	import { api_keys_copy } from '#lib/messaging.js';
	import { slide_open } from '#lib/motion.js';
	import {
		api_key_days,
		api_key_name_length,
		default_api_key_days,
		type ApiKeyDays,
	} from '@werkerai/domain';
	import { Button } from '@werkerai/ui/button';
	import { Checkbox } from '@werkerai/ui/checkbox';
	import * as Dialog from '@werkerai/ui/dialog';
	import * as Field from '@werkerai/ui/field';
	import { Input } from '@werkerai/ui/input';
	import * as Select from '@werkerai/ui/select';

	let { open = $bindable(false) }: { open?: boolean } = $props();

	type Draft = {
		name: string;
		access: 'read' | 'write';
		can_answer: boolean;
		days: ApiKeyDays;
	};

	const blank = (): Draft => ({
		name: '',
		access: 'read',
		can_answer: false,
		days: default_api_key_days,
	});

	let draft = $state(blank());
	let problem = $state<string | null>(null);
	let made = $state<string | null>(null);

	const can_write = $derived(draft.access === 'write');

	const access_label = $derived(
		can_write ? api_keys_copy.read_write : api_keys_copy.read,
	);

	/** The key is forgotten here as soon as the dialog closes. */
	function closed() {
		made = null;
		problem = null;
		draft = blank();
	}

	async function create(event: SubmitEvent) {
		event.preventDefault();
		problem = null;

		try {
			made = await create_api_key({
				name: draft.name,
				can_write,
				can_answer: can_write && draft.can_answer,
				days: draft.days,
			});
		} catch (failure) {
			problem = failure_message(failure);
		}
	}

	const chosen_days = (value: string): ApiKeyDays =>
		api_key_days.find((days) => String(days) === value) ??
		default_api_key_days;
</script>

<Dialog.Root
	bind:open
	onOpenChangeComplete={(is_open) => {
		if (!is_open) closed();
	}}
>
	<Dialog.Content>
		{#if made}
			<Dialog.Header>
				<Dialog.Title>{api_keys_copy.made_title}</Dialog.Title>
				<Dialog.Description>
					{api_keys_copy.made_description}
				</Dialog.Description>
			</Dialog.Header>
			<div
				class="flex items-center gap-2 rounded-md border bg-muted/50 p-2"
			>
				<code class="min-w-0 flex-1 font-mono text-xs break-all">
					{made}
				</code>
				<CopyButton value={made} label={api_keys_copy.copy} />
			</div>
			<Dialog.Footer>
				<Button onclick={() => (open = false)}>
					{api_keys_copy.done}
				</Button>
			</Dialog.Footer>
		{:else}
			<form class="grid gap-4" onsubmit={create} novalidate>
				<Dialog.Header>
					<Dialog.Title>{api_keys_copy.new_title}</Dialog.Title>
					<Dialog.Description>
						{api_keys_copy.new_description}
					</Dialog.Description>
				</Dialog.Header>
				<Field.Group>
					<Field.Field>
						<Field.Label for="key-name">
							{api_keys_copy.name}
						</Field.Label>
						<Input
							id="key-name"
							autocomplete="off"
							placeholder={api_keys_copy.name_example}
							maxlength={api_key_name_length}
							bind:value={draft.name}
						/>
					</Field.Field>
					<Field.Field>
						<Field.Label for="key-access">
							{api_keys_copy.access}
						</Field.Label>
						<Select.Root type="single" bind:value={draft.access}>
							<Select.Trigger id="key-access" class="w-full">
								{access_label}
							</Select.Trigger>
							<Select.Content>
								<Select.Item
									value="read"
									label={api_keys_copy.read}
								/>
								<Select.Item
									value="write"
									label={api_keys_copy.read_write}
								/>
							</Select.Content>
						</Select.Root>
						<Field.Description>
							{can_write
								? api_keys_copy.write_hint
								: api_keys_copy.read_hint}
						</Field.Description>
					</Field.Field>
					{#if can_write}
						<div transition:slide_open>
							<Field.Field orientation="horizontal">
								<Checkbox
									id="key-answers"
									bind:checked={draft.can_answer}
								/>
								<Field.Content>
									<Field.Label for="key-answers">
										{api_keys_copy.can_answer}
									</Field.Label>
									<Field.Description>
										{api_keys_copy.can_answer_hint}
									</Field.Description>
								</Field.Content>
							</Field.Field>
						</div>
					{/if}
					<Field.Field>
						<Field.Label for="key-days">
							{api_keys_copy.lasts}
						</Field.Label>
						<Select.Root
							type="single"
							bind:value={
								() => String(draft.days),
								(value) => (draft.days = chosen_days(value))
							}
						>
							<Select.Trigger id="key-days" class="w-full">
								{api_keys_copy.days(draft.days)}
							</Select.Trigger>
							<Select.Content>
								{#each api_key_days as days (days)}
									<Select.Item
										value={String(days)}
										label={api_keys_copy.days(days)}
									/>
								{/each}
							</Select.Content>
						</Select.Root>
					</Field.Field>
					{#if problem}
						<Field.Error>{problem}</Field.Error>
					{/if}
				</Field.Group>
				<Dialog.Footer>
					<Button
						type="button"
						variant="ghost"
						onclick={() => (open = false)}
					>
						{api_keys_copy.cancel}
					</Button>
					<Button
						type="submit"
						disabled={
							!draft.name.trim() || create_api_key.pending > 0
						}
					>
						{create_api_key.pending > 0
							? api_keys_copy.creating
							: api_keys_copy.create}
					</Button>
				</Dialog.Footer>
			</form>
		{/if}
	</Dialog.Content>
</Dialog.Root>

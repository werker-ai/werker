<script lang="ts">
	import {
		can_save,
		draft_from_saved,
		keeps_password,
		other_server,
		preset_of,
		use_preset,
	} from '#lib/components/admin/email/draft.js';
	import EmailTest from '#lib/components/admin/email/test-card.svelte';
	import {
		get_email_settings,
		remove_email_settings,
		save_email_settings,
	} from '#lib/remote/email.remote.js';
	import { failure_message } from '#lib/failure-message.js';
	import { email_copy as copy } from '#lib/messaging.js';
	import { slide_open } from '#lib/motion.js';
	import {
		email_preset_names,
		email_presets,
		email_securities,
	} from '@werkerai/domain';
	import * as Alert from '@werkerai/ui/alert';
	import { Badge } from '@werkerai/ui/badge';
	import { Button } from '@werkerai/ui/button';
	import * as Card from '@werkerai/ui/card';
	import * as Field from '@werkerai/ui/field';
	import { Input } from '@werkerai/ui/input';
	import * as Select from '@werkerai/ui/select';
	import { untrack } from 'svelte';
	import { toast } from 'svelte-sonner';

	/** The instance's email connection, and a test of it. */
	let { email }: { email: string } = $props();

	const saved = $derived(await get_email_settings());
	let draft = $state(untrack(() => draft_from_saved(saved)));

	// Kept apart from the server, so typing one does not change it.
	let provider = $state<string>(untrack(() => preset_of(draft)));
	let working = $state(false);
	let problem = $state<string | null>(null);

	const provider_name = (name: string) =>
		email_preset_names
			.filter((preset) => preset === name)
			.map((preset) => email_presets[preset].name)[0] ?? copy.other;

	async function run(work: () => Promise<void>, done: string) {
		working = true;
		problem = null;

		try {
			await work();
			draft = draft_from_saved(await get_email_settings());
			provider = preset_of(draft);
			toast.success(done);
		} catch (failure) {
			problem = failure_message(failure);
		} finally {
			working = false;
		}
	}

	const save = () =>
		run(
			() =>
				save_email_settings({ ...draft, port: Number(draft.port) }),
			copy.saved,
		);

	const remove = () =>
		run(() => remove_email_settings(), copy.removed);
</script>

<div class="grid max-w-5xl gap-4">
	<Card.Root data-submit-scope>
		<Card.Header>
			<Card.Title>{copy.title}</Card.Title>
			<Card.Description>{copy.description}</Card.Description>
			<Card.Action>
				<Badge variant="outline">
					{saved ? copy.status_on : copy.status_off}
				</Badge>
			</Card.Action>
		</Card.Header>
		<Card.Content class="grid gap-5">
			<Field.Group>
				<Field.Field>
					<Field.Label for="email-provider">
						{copy.provider}
					</Field.Label>
					<Select.Root
						type="single"
						bind:value={provider}
						onValueChange={(name) =>
							(draft = use_preset(draft, name))
						}
					>
						<Select.Trigger id="email-provider" class="w-full">
							{provider_name(provider)}
						</Select.Trigger>
						<Select.Content>
							{#each
								[...email_preset_names, other_server] as name (name)
							}
								<Select.Item
									value={name}
									label={provider_name(name)}
								/>
							{/each}
						</Select.Content>
					</Select.Root>
				</Field.Field>
				<div class="grid gap-4 sm:grid-cols-[1fr_6rem_10rem]">
					<Field.Field>
						<Field.Label for="email-host">{copy.host}</Field.Label>
						<Input
							id="email-host"
							class="font-mono"
							autocomplete="off"
							bind:value={draft.host}
						/>
					</Field.Field>
					<Field.Field>
						<Field.Label for="email-port">{copy.port}</Field.Label>
						<Input
							id="email-port"
							inputmode="numeric"
							autocomplete="off"
							bind:value={draft.port}
						/>
					</Field.Field>
					<Field.Field>
						<Field.Label for="email-security">
							{copy.security}
						</Field.Label>
						<Select.Root type="single" bind:value={draft.security}>
							<Select.Trigger id="email-security" class="w-full">
								{copy.securities[draft.security]}
							</Select.Trigger>
							<Select.Content>
								{#each email_securities as name (name)}
									<Select.Item
										value={name}
										label={copy.securities[name]}
									/>
								{/each}
							</Select.Content>
						</Select.Root>
					</Field.Field>
				</div>
				<div class="grid gap-4 sm:grid-cols-2">
					<Field.Field>
						<Field.Label for="email-username">
							{copy.username}
						</Field.Label>
						<Input
							id="email-username"
							class="font-mono"
							autocomplete="off"
							bind:value={draft.username}
						/>
					</Field.Field>
					<Field.Field>
						<Field.Label for="email-password">
							{copy.password}
						</Field.Label>
						<Input
							id="email-password"
							type="password"
							class="font-mono"
							autocomplete="new-password"
							bind:value={draft.password}
						/>
						<Field.Description>
							{keeps_password(draft, saved)
								? copy.password_saved
								: copy.password_hint}
						</Field.Description>
					</Field.Field>
					<Field.Field>
						<Field.Label for="email-from-name">
							{copy.from_name}
						</Field.Label>
						<Input
							id="email-from-name"
							autocomplete="off"
							bind:value={draft.from_name}
						/>
					</Field.Field>
					<Field.Field>
						<Field.Label for="email-from-address">
							{copy.from_address}
						</Field.Label>
						<Input
							id="email-from-address"
							type="email"
							autocomplete="off"
							bind:value={draft.from_address}
						/>
						<Field.Description>{copy.from_hint}</Field.Description>
					</Field.Field>
				</div>
			</Field.Group>

			{#if problem}
				<div transition:slide_open>
					<Alert.Root variant="destructive">
						<Alert.Description>{problem}</Alert.Description>
					</Alert.Root>
				</div>
			{/if}

			<div class="flex items-center gap-2">
				<Button
					disabled={working || !can_save(draft, saved)}
					onclick={save}
					data-submit
				>
					{working ? copy.saving : copy.save}
				</Button>
				{#if saved}
					<Button variant="ghost" disabled={working} onclick={remove}>
						{copy.remove}
					</Button>
				{/if}
			</div>
		</Card.Content>
	</Card.Root>

	{#if saved}
		<div transition:slide_open>
			<EmailTest {email} />
		</div>
	{/if}
</div>

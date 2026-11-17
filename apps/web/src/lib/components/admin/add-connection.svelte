<script lang="ts">
	import * as Alert from '#lib/components/ui/alert/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Dialog from '#lib/components/ui/dialog/index.js';
	import * as Field from '#lib/components/ui/field/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import * as Select from '#lib/components/ui/select/index.js';
	import { connection_schema } from '#lib/connection-schemas.js';
	import {
		create_connection,
		get_connection_adapters,
	} from '#lib/connections.remote.js';
	import { connection_copy } from '#lib/messaging.js';
	import PlusIcon from '@lucide/svelte/icons/plus';
	import { toast } from 'svelte-sonner';

	const access = $derived(await get_connection_adapters());

	const connection_form =
		create_connection.preflight(connection_schema);

	const { adapter, _key } = connection_form.fields;

	const check = () =>
		connection_form.validate({ preflightOnly: true });

	let open = $state(false);
</script>

{#if access.can_create}
	<Dialog.Root bind:open>
		<Dialog.Trigger>
			{#snippet child({ props })}
				<Button {...props}><PlusIcon />{connection_copy.add}</Button>
			{/snippet}
		</Dialog.Trigger>
		<Dialog.Content>
			<Dialog.Header>
				<Dialog.Title>{connection_copy.add}</Dialog.Title>
				<Dialog.Description>
					{connection_copy.description}
				</Dialog.Description>
			</Dialog.Header>
			<form
				novalidate
				{...connection_form.enhance(async (submitted) => {
					await submitted.submit();
					if (submitted.result?.saved) {
						submitted.element.reset();
						open = false;
						toast.success(connection_copy.saved);
					}
				})}
				oninput={check}
				onfocusout={check}
			>
				<Field.Group>
					{#each connection_form.fields.issues() ?? [] as issue, index (index)}
						<Alert.Root variant="destructive">
							<Alert.Description>{issue.message}</Alert.Description>
						</Alert.Root>
					{/each}
					<Field.Field
						data-invalid={adapter.issues()?.length ? true : undefined}
					>
						<Field.Label for="connection-provider">
							{connection_copy.provider}
						</Field.Label>
						<Select.Root
							type="single"
							name={adapter.as('hidden', '').name}
							value={adapter.value() ?? ''}
							onValueChange={(value) => adapter.set(value)}
						>
							<Select.Trigger id="connection-provider" class="w-full">
								{adapter.value() || connection_copy.provider_required}
							</Select.Trigger>
							<Select.Content>
								{#each access.adapters as provider (provider)}
									<Select.Item value={provider}>
										{provider}
									</Select.Item>
								{/each}
							</Select.Content>
						</Select.Root>
						<Field.Error errors={adapter.issues()?.slice(0, 1)} />
					</Field.Field>
					<Field.Field
						data-invalid={_key.issues()?.length ? true : undefined}
					>
						<Field.Label for="connection-key">
							{connection_copy.key}
						</Field.Label>
						<Input
							id="connection-key"
							autocomplete="off"
							{..._key.as('password')}
						/>
						<Field.Error errors={_key.issues()?.slice(0, 1)} />
					</Field.Field>
					<Button
						type="submit"
						disabled={connection_form.pending > 0}
					>
						{connection_form.pending > 0
							? connection_copy.saving
							: connection_copy.save}
					</Button>
				</Field.Group>
			</form>
		</Dialog.Content>
	</Dialog.Root>
{/if}

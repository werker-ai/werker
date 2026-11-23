<script lang="ts">
	import * as Alert from '#lib/components/ui/alert/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Field from '#lib/components/ui/field/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import * as Select from '#lib/components/ui/select/index.js';
	import { Textarea } from '#lib/components/ui/textarea/index.js';
	import {
		service_text,
		type ServiceEntry,
	} from '#lib/connection-catalog.js';
	import { connection_schema } from '#lib/connection-schemas.js';
	import { create_connection } from '#lib/connections.remote.js';
	import { connection_copy } from '#lib/messaging.js';
	import ExternalLinkIcon from '@lucide/svelte/icons/external-link';
	import type { ConnectionSummary } from '@werkerai/domain';

	/**
	 * The fields one catalogue entry needs. A preset supplies its own
	 * endpoint and authentication as hidden inputs, so the user enters
	 * only a name and a credential; a custom HTTP API or MCP server
	 * asks for the endpoint and how to authenticate.
	 */
	let {
		entry,
		connection,
		onsaved,
	}: {
		entry: ServiceEntry;
		/** The saved connection being edited; absent when connecting. */
		connection?: ConnectionSummary;
		onsaved: () => void;
	} = $props();

	const uid = $props.id();
	const text = $derived(service_text(entry));

	const connection_form = $derived(
		create_connection
			.for(connection?.id ?? `new-${entry.id}`)
			.preflight(connection_schema),
	);

	const fields = $derived(connection_form.fields);
	const preset = $derived(entry.preset);

	const service = $derived(
		entry.adapter === 'http' || entry.adapter === 'mcp',
	);

	const custom = $derived(service && !preset);

	const auth = $derived(
		preset?.auth ??
			(custom
				? (fields.auth.value() ?? connection?.config.auth ?? 'bearer')
				: 'bearer'),
	);

	const auth_labels = {
		bearer: connection_copy.auth_bearer,
		header: connection_copy.auth_header,
		none: connection_copy.auth_none,
	};

	let problem = $state<string | null>(null);

	const check = () =>
		connection_form.validate({ preflightOnly: true });

	function clear_key() {
		const key = connection_form.fields._key;
		key.set('');
	}

	function select_auth(value: 'bearer' | 'header' | 'none') {
		const auth_field = connection_form.fields.auth;
		auth_field.set(value);

		if (value === 'none') clear_key();
		void check();
	}
</script>

<form
	novalidate
	{...connection_form.enhance(async (submitted) => {
		problem = null;
		try {
			await submitted.submit();
			if (submitted.result?.saved) {
				clear_key();
				submitted.element.reset();
				onsaved();
			}
		} catch {
			problem = connection_copy.operation_failed;
		}
	})}
	oninput={check}
	onfocusout={check}
>
	<input {...fields.id.as('hidden', connection?.id ?? '')} />
	<input {...fields.adapter.as('hidden', entry.adapter)} />
	<input {...fields.service.as('hidden', entry.service ?? '')} />
	{#if preset}
		<input {...fields.base_url.as('hidden', preset.base_url)} />
		<input {...fields.auth.as('hidden', preset.auth)} />
		<input
			{...fields.header_name.as('hidden', preset.header_name ?? '')}
		/>
		<input
			{...fields.check_path.as('hidden', preset.check_path ?? '')}
		/>
	{/if}
	<Field.Group>
		{#if problem}
			<Alert.Root variant="destructive">
				<Alert.Description>{problem}</Alert.Description>
			</Alert.Root>
		{/if}
		{#each connection_form.fields.issues() ?? [] as issue, index (index)}
			<Alert.Root variant="destructive">
				<Alert.Description>{issue.message}</Alert.Description>
			</Alert.Root>
		{/each}
		<Field.Field
			data-invalid={fields.name.issues()?.length ? true : undefined}
		>
			<Field.Label for={`${uid}-name`}>
				{connection_copy.name}
			</Field.Label>
			<Input
				id={`${uid}-name`}
				{...fields.name.as('text', connection?.name ?? text.name)}
			/>
			<Field.Description>
				{connection_copy.name_hint}
			</Field.Description>
			<Field.Error errors={fields.name.issues()?.slice(0, 1)} />
		</Field.Field>
		{#if entry.adapter === 'github'}
			<Field.Field
				data-invalid={fields.repositories.issues()?.length
					? true
					: undefined}
			>
				<Field.Label for={`${uid}-repositories`}>
					{connection_copy.repositories}
				</Field.Label>
				<Textarea
					id={`${uid}-repositories`}
					{...fields.repositories.as(
						'text',
						connection?.config.repositories?.join('\n') ?? '',
					)}
				/>
				<Field.Description>
					{connection_copy.repositories_hint}
				</Field.Description>
				<Field.Error
					errors={fields.repositories.issues()?.slice(0, 1)}
				/>
			</Field.Field>
		{:else if !preset}
			<Field.Field
				data-invalid={fields.base_url.issues()?.length
					? true
					: undefined}
			>
				<Field.Label for={`${uid}-url`}>
					{connection_copy.url}
				</Field.Label>
				<Input
					id={`${uid}-url`}
					{...fields.base_url.as('url', connection?.base_url ?? '')}
				/>
				<Field.Description>
					{custom
						? connection_copy.url_hint
						: connection_copy.model_url_hint}
				</Field.Description>
				<Field.Description>
					{connection_copy.url_visibility_hint}
				</Field.Description>
				{#if connection && auth !== 'none'}
					<Field.Description>
						{connection_copy.endpoint_credentials_hint}
					</Field.Description>
				{/if}
				<Field.Error errors={fields.base_url.issues()?.slice(0, 1)} />
			</Field.Field>
		{/if}
		{#if custom}
			{#if entry.adapter === 'http'}
				<Field.Field
					data-invalid={fields.check_path.issues()?.length
						? true
						: undefined}
				>
					<Field.Label for={`${uid}-check-path`}>
						{connection_copy.check_path}
					</Field.Label>
					<Input
						id={`${uid}-check-path`}
						{...fields.check_path.as(
							'text',
							connection?.config.check_path ?? '',
						)}
					/>
					<Field.Description>
						{connection_copy.check_path_hint}
					</Field.Description>
					<Field.Error
						errors={fields.check_path.issues()?.slice(0, 1)}
					/>
				</Field.Field>
			{/if}
			<Field.Field>
				<Field.Label for={`${uid}-auth`}>
					{connection_copy.auth}
				</Field.Label>
				<Select.Root
					type="single"
					name={fields.auth.as('hidden', 'bearer').name}
					value={auth}
					onValueChange={(value) => {
						// SAFETY: these are the only values offered by this select.
						select_auth(value as 'bearer' | 'header' | 'none');
					}}
				>
					<Select.Trigger id={`${uid}-auth`} class="w-full">
						{auth_labels[auth]}
					</Select.Trigger>
					<Select.Content>
						<Select.Item value="bearer">
							{connection_copy.auth_bearer}
						</Select.Item>
						<Select.Item value="header">
							{connection_copy.auth_header}
						</Select.Item>
						<Select.Item value="none">
							{connection_copy.auth_none}
						</Select.Item>
					</Select.Content>
				</Select.Root>
			</Field.Field>
			{#if auth === 'header'}
				<Field.Field
					data-invalid={fields.header_name.issues()?.length
						? true
						: undefined}
				>
					<Field.Label for={`${uid}-header`}>
						{connection_copy.header_name}
					</Field.Label>
					<Input
						id={`${uid}-header`}
						{...fields.header_name.as(
							'text',
							connection?.config.header_name ?? '',
						)}
					/>
					<Field.Error
						errors={fields.header_name.issues()?.slice(0, 1)}
					/>
				</Field.Field>
			{/if}
		{/if}
		{#if auth === 'none'}
			{#if preset}
				<p class="text-sm text-muted-foreground">
					{connection_copy.no_key_needed}
				</p>
			{/if}
		{:else}
			<Field.Field
				data-invalid={fields._key.issues()?.length ? true : undefined}
			>
				<div class="flex items-center justify-between gap-3">
					<Field.Label for={`${uid}-key`}>
						{text.key ?? connection_copy.key}
					</Field.Label>
					{#if entry.key_url}
						<a
							href={entry.key_url}
							target="_blank"
							rel="noreferrer"
							class="inline-flex items-center gap-1 text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
						>
							{connection_copy.key_url}
							<ExternalLinkIcon class="size-3" aria-hidden="true" />
						</a>
					{/if}
				</div>
				<Input
					id={`${uid}-key`}
					autocomplete="off"
					{...fields._key.as('password', '')}
				/>
				{#if text.key_hint}
					<Field.Description>{text.key_hint}</Field.Description>
				{/if}
				{#if connection}
					<Field.Description>
						{connection_copy.key_keep}
					</Field.Description>
				{/if}
				<Field.Error errors={fields._key.issues()?.slice(0, 1)} />
			</Field.Field>
		{/if}
		<div class="grid gap-2">
			<Button type="submit" disabled={connection_form.pending > 0}>
				{#if connection_form.pending > 0}
					{connection_copy.saving}
				{:else if connection}
					{connection_copy.update}
				{:else}
					{connection_copy.save}
				{/if}
			</Button>
			<p class="text-center text-xs text-muted-foreground">
				{connection_copy.secure_note}
			</p>
		</div>
	</Field.Group>
</form>

<script lang="ts">
	import {
		allow_all_models,
		check_models,
		get_models,
		set_allowed_models,
	} from '#lib/admin.remote.js';
	import {
		all_switched,
		allowance_change,
		availability,
		availability_variant,
		available,
		has_unsaved,
		is_allowed,
		usable,
	} from '#lib/components/admin/model-allowance.js';
	import {
		DataTable,
		type Column,
	} from '#lib/components/data-table/index.js';
	import { Badge } from '#lib/components/ui/badge/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Empty from '#lib/components/ui/empty/index.js';
	import { Switch } from '#lib/components/ui/switch/index.js';
	import { failure_message } from '#lib/failure-message.js';
	import { admin_copy } from '#lib/messaging.js';
	import BoxIcon from '@lucide/svelte/icons/box';
	import type { TenantModel, TenantModels } from '@werkerai/domain';

	/**
	 * The chat models a tenant's connections offer, with a switch per
	 * model for whether runs may use it and each provider's last check.
	 */
	let { settings }: { settings: TenantModels } = $props();

	// Switch changes not saved yet, by model ID.
	let draft = $state<Record<string, boolean>>({});
	let busy = $state<'saving' | 'checking' | null>(null);
	let problem = $state<string | null>(null);

	const unsaved = $derived(has_unsaved(settings.models, draft));

	const when = (value: string) =>
		new Date(value).toLocaleString(undefined, {
			dateStyle: 'medium',
			timeStyle: 'short',
		});

	const switchable = $derived(settings.models.filter(available));

	const on_count = $derived(
		switchable.filter((model) => is_allowed(model, draft)).length,
	);

	/** Switches every available model on or off, as unsaved changes. */
	function switch_all(on: boolean) {
		draft = all_switched(settings.models, on);
	}

	async function save() {
		busy = 'saving';
		problem = null;

		try {
			const change = allowance_change(settings.models, draft);

			await (change.all
				? allow_all_models()
				: set_allowed_models(change.model_ids));
			draft = {};
		} catch (failure) {
			problem = failure_message(failure);
		} finally {
			busy = null;
		}
	}

	async function check_now() {
		busy = 'checking';
		problem = null;

		try {
			await check_models();
			// A worker checks each provider; give it a moment, then re-read.
			await new Promise((resolve) => setTimeout(resolve, 3000));
			await get_models().refresh();
		} catch (failure) {
			problem = failure_message(failure);
		} finally {
			busy = null;
		}
	}

	const columns: Column<TenantModel>[] = [
		{
			key: 'allowed',
			label: admin_copy.allowed,
			sort: (model) => (is_allowed(model, draft) ? 0 : 1),
			class: 'w-0',
		},
		{
			key: 'model',
			label: admin_copy.model,
			sort: (model) => `${model.label} ${model.id}`,
		},
		{
			key: 'provider',
			label: admin_copy.provider,
			text: (model) => model.adapter,
			sort: (model) => model.adapter,
			filter: (model) => model.adapter,
			class: 'hidden sm:table-cell',
		},
		{
			key: 'availability',
			label: admin_copy.availability,
			sort: availability,
			filter: availability,
		},
	];
</script>

<p class="text-sm text-muted-foreground">
	{admin_copy.models_description}
</p>
<div class="flex flex-col gap-1 text-sm">
	<p class="font-medium">
		{settings.restricted
			? admin_copy.some_allowed(settings.models.filter(usable).length)
			: admin_copy.all_allowed}
	</p>
	{#each settings.checks as check (check.connection_id)}
		<p
			class={check.error
				? 'text-destructive'
				: 'text-muted-foreground'}
		>
			{#if check.error}
				{admin_copy.check_failed(check.adapter, check.error)}
			{:else if check.checked_at}
				{admin_copy.check_ok(check.adapter, when(check.checked_at))}
			{:else}
				{admin_copy.check_never(check.adapter)}
			{/if}
		</p>
	{/each}
	{#if unsaved && on_count === 0}
		<p class="text-muted-foreground">
			{admin_copy.none_allowed}
		</p>
	{/if}
	{#if problem}
		<p class="text-destructive" role="alert">{problem}</p>
	{/if}
</div>
<div class="overflow-hidden rounded-xl border bg-card">
	<DataTable
		rows={[...settings.models]}
		{columns}
		key={(model) => model.id}
		label={admin_copy.models_label}
		noun={admin_copy.models_noun}
	>
		{#snippet actions()}
			<div class="flex flex-wrap gap-2">
				<Button
					variant="outline"
					size="sm"
					disabled={busy !== null}
					onclick={check_now}
				>
					{busy === 'checking'
						? admin_copy.checking
						: admin_copy.check_now}
				</Button>
				{#if on_count < switchable.length}
					<Button
						variant="outline"
						size="sm"
						disabled={busy !== null}
						onclick={() => switch_all(true)}
					>
						{admin_copy.all_on}
					</Button>
				{/if}
				{#if on_count > 0}
					<Button
						variant="outline"
						size="sm"
						disabled={busy !== null}
						onclick={() => switch_all(false)}
					>
						{admin_copy.all_off}
					</Button>
				{/if}
				{#if unsaved}
					<Button
						variant="ghost"
						size="sm"
						disabled={busy !== null}
						onclick={() => (draft = {})}
					>
						{admin_copy.cancel}
					</Button>
					<Button
						size="sm"
						disabled={busy !== null || on_count === 0}
						onclick={save}
					>
						{busy === 'saving' ? admin_copy.saving : admin_copy.save}
					</Button>
				{/if}
			</div>
		{/snippet}
		{#snippet cell(model, column)}
			{#if column === 'allowed'}
				<Switch
					checked={is_allowed(model, draft)}
					disabled={!available(model) || busy !== null}
					aria-label={admin_copy.allow_model(model.label)}
					onCheckedChange={(checked) => (draft[model.id] = checked)}
				/>
			{:else if column === 'model'}
				<div class="flex flex-col">
					<span class="font-medium">{model.label}</span>
					{#if model.label !== model.id}
						<span
							class="font-mono text-xs break-all text-muted-foreground"
						>
							{model.id}
						</span>
					{/if}
				</div>
			{:else if column === 'availability'}
				<Badge variant={availability_variant(model)}>
					{availability(model)}
				</Badge>
			{/if}
		{/snippet}
		{#snippet empty()}
			<Empty.Root>
				<Empty.Header>
					<Empty.Media variant="icon"><BoxIcon /></Empty.Media>
					<Empty.Description>
						{admin_copy.no_models}
					</Empty.Description>
				</Empty.Header>
			</Empty.Root>
		{/snippet}
	</DataTable>
</div>

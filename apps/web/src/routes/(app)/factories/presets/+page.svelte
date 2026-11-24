<script lang="ts">
	import EditMember from '#lib/components/factory/edit-member.svelte';
	import StarterList from '#lib/components/factory/starter-list.svelte';
	import HistorySheet from '#lib/components/history/history-sheet.svelte';
	import PageHeader from '#lib/components/page-header.svelte';
	import { Badge } from '#lib/components/ui/badge/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Card from '#lib/components/ui/card/index.js';
	import {
		get_factory_presets,
		reset_factory_preset,
		save_factory_preset,
	} from '#lib/factories.remote.js';
	import {
		delete_factory_starter,
		get_factory_starters,
		rename_factory_starter,
	} from '#lib/factory-starters.remote.js';
	import {
		factories_copy,
		factory_starters_copy,
		product,
	} from '#lib/messaging.js';
	import {
		get_capabilities,
		get_run_models,
	} from '#lib/runs.remote.js';
	import { page } from '$app/state';
	import type { FactoryPreset } from '@werkerai/domain';
	import { toast } from 'svelte-sonner';

	const [presets, starters, models, capabilities] = $derived(
		await Promise.all([
			get_factory_presets(),
			get_factory_starters(),
			get_run_models(),
			get_capabilities(),
		]),
	);

	// Capabilities are `name@version`; presets allow tools by name.
	const available = $derived(
		['shell', 'classify'].filter((tool) =>
			capabilities.some((capability) =>
				capability.startsWith(`${tool}@`),
			),
		),
	);

	/** The preset as the form edits it, with its defaults resolved. */
	const resolved = (preset: FactoryPreset) => ({
		id: preset.role,
		name: preset.name,
		instructions: preset.instructions,
		responsibilities: preset.responsibilities,
		model_id:
			(
				models.find((model) => model.id === preset.model_id) ??
				models[0]
			)?.id ?? '',
		allowed_tools:
			preset.allowed_tools ??
			(preset.role === 'member' ? available : []),
	});

	let resetting = $state<FactoryPreset['role'] | null>(null);

	async function reset(role: FactoryPreset['role']) {
		resetting = role;

		try {
			await reset_factory_preset(role);
			toast.success(factories_copy.preset_reset);
		} catch (error) {
			toast.error(
				error instanceof Error ? error.message : String(error),
			);
		} finally {
			resetting = null;
		}
	}
</script>

<svelte:head>
	<title>{factories_copy.presets_title} | {product.name}</title>
</svelte:head>

<div class="mx-auto flex w-full max-w-5xl flex-col gap-6 p-4 md:p-6">
	<PageHeader
		title={factories_copy.presets_title}
		description={factories_copy.presets_description}
	/>

	<div class="grid items-start gap-4 lg:grid-cols-2">
		{#each presets as preset (preset.role)}
			{@const start = resolved(preset)}
			<Card.Root>
				<Card.Header>
					<Card.Title class="flex flex-wrap items-center gap-2">
						{preset.role === 'lead'
							? factories_copy.lead
							: factories_copy.member}
						<Badge
							variant={preset.customised ? 'default' : 'secondary'}
						>
							{preset.customised
								? factories_copy.preset_edited
								: factories_copy.preset_builtin}
						</Badge>
					</Card.Title>
					<Card.Action class="flex items-center gap-1">
						{#if preset.customised && page.data.edit_permissions.agent}
							<Button
								variant="ghost"
								size="sm"
								class="text-muted-foreground"
								disabled={resetting === preset.role}
								onclick={() => reset(preset.role)}
							>
								{factories_copy.reset_preset}
							</Button>
						{/if}
						<HistorySheet
							type="factory_preset"
							id={preset.role}
							can_restore={page.data.edit_permissions.agent}
						/>
					</Card.Action>
				</Card.Header>
				<Card.Content>
					{#if page.data.edit_permissions.agent}
						<!-- A reset or save starts the form again from the stored preset. -->
						{#key `${preset.customised}:${JSON.stringify(start)}`}
							<EditMember
								member={start}
								{models}
								save_label={factories_copy.save_preset}
								tools_hint={preset.role === 'lead'
									? factories_copy.lead_tools_hint
									: factories_copy.tools_notice}
								save={async (input) => {
									await save_factory_preset({
										role: preset.role,
										...input,
									});
									toast.success(factories_copy.preset_saved);
								}}
							/>
						{/key}
					{:else}
						<dl class="grid gap-3 text-sm">
							<div>
								<dt class="font-medium">
									{factories_copy.member_name}
								</dt>
								<dd class="text-muted-foreground">{start.name}</dd>
							</div>
							<div>
								<dt class="font-medium">
									{factories_copy.instructions}
								</dt>
								<dd class="whitespace-pre-wrap text-muted-foreground">
									{start.instructions}
								</dd>
							</div>
							<div>
								<dt class="font-medium">
									{factories_copy.responsibilities}
								</dt>
								<dd class="whitespace-pre-wrap text-muted-foreground">
									{start.responsibilities}
								</dd>
							</div>
						</dl>
					{/if}
				</Card.Content>
			</Card.Root>
		{/each}
	</div>

	<section class="grid gap-3">
		<div class="grid gap-1">
			<h2 class="text-sm font-medium">
				{factory_starters_copy.title}
			</h2>
			<p class="max-w-prose text-sm text-muted-foreground">
				{factory_starters_copy.description}
			</p>
		</div>
		<StarterList
			{starters}
			editable={page.data.edit_permissions.agent}
			rename={async (input) => {
				await rename_factory_starter(input);
				toast.success(factory_starters_copy.renamed);
			}}
			remove={async (starter_id) => {
				try {
					await delete_factory_starter(starter_id);
					toast.success(factory_starters_copy.removed);
				} catch (error) {
					toast.error(
						error instanceof Error ? error.message : String(error),
					);
				}
			}}
		/>
	</section>
</div>

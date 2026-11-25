<script lang="ts">
	import {
		DataTable,
		type Column,
		type RowAction,
	} from '#lib/components/data-table/index.js';
	import CreateFactory from '#lib/components/factory/create-factory.svelte';
	import PageHeader from '#lib/components/page-header.svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Dialog from '#lib/components/ui/dialog/index.js';
	import * as Empty from '#lib/components/ui/empty/index.js';
	import {
		create_factory,
		get_factories,
		get_factory_presets,
	} from '#lib/factories.remote.js';
	import { get_factory_starters } from '#lib/factory-starters.remote.js';
	import { live_events } from '#lib/live-events.js';
	import { factories_copy, product } from '#lib/messaging.js';
	import {
		get_capabilities,
		get_run_models,
	} from '#lib/runs.remote.js';
	import { get_agents } from '#lib/workflows.remote.js';
	import { goto } from '$app/navigation';
	import ArrowUpRightIcon from '@lucide/svelte/icons/arrow-up-right';
	import FactoryIcon from '@lucide/svelte/icons/factory';
	import PlusIcon from '@lucide/svelte/icons/plus';
	import SlidersHorizontalIcon from '@lucide/svelte/icons/sliders-horizontal';
	import type { Factory } from '@werkerai/domain';
	import { fromStore } from 'svelte/store';

	// One await for all, so the dialog opens without a second wait.
	const [first, presets, starters, agents, models, capabilities] =
		$derived(
			await Promise.all([
				get_factories(),
				get_factory_presets(),
				get_factory_starters(),
				get_agents(),
				get_run_models(),
				get_capabilities(),
			]),
		);

	// The list as it was read, then as the stream reports it. The
	// stream closes when this page is left.
	const live = fromStore(
		live_events<{ factories: Factory[] }>('/factories/activity', [
			'factories',
		]),
	);

	const data = $derived({
		factories: live.current.factories ?? first.factories,
		can_create: first.can_create,
	});

	// Capabilities are `name@version`; members allow tools by name.
	const tools = $derived(
		(['shell', 'classify'] as const).filter((tool) =>
			capabilities.some((capability) =>
				capability.startsWith(`${tool}@`),
			),
		),
	);

	let creating = $state(false);

	const columns: Column<Factory>[] = [
		{
			key: 'name',
			label: factories_copy.column_name,
			text: (factory) => factory.name,
			sort: (factory) => factory.name.toLowerCase(),
			cell_class: 'max-w-xs truncate font-medium',
		},
		{
			key: 'about',
			label: factories_copy.column_about,
			text: (factory) => factory.description,
			class: 'hidden sm:table-cell',
			cell_class: 'max-w-md truncate text-muted-foreground',
		},
		{
			key: 'team',
			label: factories_copy.column_team,
			text: (factory) => String(factory.members.length),
			sort: (factory) => factory.members.length,
			class: 'text-end',
			cell_class: 'tabular-nums',
		},
	];

	const row_actions = (factory: Factory): RowAction[] => [
		{
			label: factories_copy.open,
			icon: ArrowUpRightIcon,
			run: () => goto(`/factories/${factory.id}`),
		},
	];
</script>

{#snippet new_factory()}
	<Button size="sm" onclick={() => (creating = true)}>
		<PlusIcon />
		{factories_copy.new_factory}
	</Button>
{/snippet}

<svelte:head>
	<title>{factories_copy.title} | {product.name}</title>
</svelte:head>

<div class="flex flex-col gap-6 p-4 md:p-6">
	<PageHeader
		title={factories_copy.title}
		description={factories_copy.description_text}
	>
		{#snippet actions()}
			<div class="flex items-center gap-2">
				<Button variant="outline" size="sm" href="/factories/presets">
					<SlidersHorizontalIcon />
					{factories_copy.presets}
				</Button>
				{#if data.can_create && data.factories.length > 0}
					{@render new_factory()}
				{/if}
			</div>
		{/snippet}
	</PageHeader>

	{#if data.factories.length > 0}
		<div class="overflow-hidden rounded-xl border bg-card">
			<DataTable
				rows={[...data.factories]}
				{columns}
				key={(factory) => factory.id}
				label={factories_copy.table_label}
				noun={factories_copy.search_noun}
				href={(factory) => `/factories/${factory.id}`}
				{row_actions}
			/>
		</div>
	{:else}
		<Empty.Root class="rounded-xl border border-dashed py-16">
			<Empty.Header>
				<Empty.Media variant="icon"><FactoryIcon /></Empty.Media>
				<Empty.Title>{factories_copy.empty}</Empty.Title>
				<Empty.Description>
					{factories_copy.empty_hint}
				</Empty.Description>
			</Empty.Header>
			{#if data.can_create}
				<Empty.Content>{@render new_factory()}</Empty.Content>
			{/if}
		</Empty.Root>
	{/if}
</div>

<Dialog.Root bind:open={creating}>
	<Dialog.Content class="sm:max-w-xl">
		<Dialog.Header>
			<Dialog.Title>{factories_copy.new_factory}</Dialog.Title>
			<Dialog.Description>
				{factories_copy.create_description}
			</Dialog.Description>
		</Dialog.Header>
		<CreateFactory
			agents={agents.map(({ id, name }) => ({ id, name }))}
			{models}
			{tools}
			{presets}
			{starters}
			create={async (input) => {
				const id = await create_factory(input);
				await goto(`/factories/${id}`);
			}}
		/>
	</Dialog.Content>
</Dialog.Root>

<script lang="ts">
	import {
		DataTable,
		type Column,
		type RowAction,
	} from '#lib/components/data-table/index.js';
	import NewFactory from '#lib/components/factory/new-factory.svelte';
	import Archive from '#lib/components/item/archive.svelte';
	import { lifecycle_actions } from '#lib/components/item/lifecycle-actions.js';
	import PageHeader from '#lib/components/page/header.svelte';
	import { parse_time } from '#lib/duration.js';
	import { live_events } from '#lib/live-events.js';
	import {
		factories_copy,
		product,
		table_copy,
	} from '#lib/messaging.js';
	import { date_and_time } from '#lib/observability/format.js';
	import { get_dictation_ready } from '#lib/remote/dictation.remote.js';
	import { get_factories } from '#lib/remote/factories.remote.js';
	import {
		get_capabilities,
		get_mentionable,
		get_run_models,
	} from '#lib/remote/runs.remote.js';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import ArrowUpRightIcon from '@lucide/svelte/icons/arrow-up-right';
	import FactoryIcon from '@lucide/svelte/icons/factory';
	import PlusIcon from '@lucide/svelte/icons/plus';
	import SlidersHorizontalIcon from '@lucide/svelte/icons/sliders-horizontal';
	import type { Factory } from '@werkerai/domain';
	import { Button } from '@werkerai/ui/button';
	import * as Empty from '@werkerai/ui/empty';
	import { fromStore } from 'svelte/store';

	const nothing_to_mention = {
		connections: [],
		agents: [],
		workflows: [],
		projects: [],
		starters: [],
	};

	// A factory is made by a creation run, as on /new.
	const can_describe = $derived(
		page.data.run_permissions.run_workflow,
	);

	// One await for all, so the dialog opens without a second wait.
	const [first, models, capabilities, dictation, mentionable] =
		$derived(
			await Promise.all([
				get_factories(),
				get_run_models(),
				get_capabilities(),
				can_describe ? get_dictation_ready() : false,
				can_describe ? get_mentionable() : nothing_to_mention,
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
		can_create: first.can_create && can_describe,
	});

	// A saved team's Try it opens /factories?new&starter=…, the dialog
	// open with that team picked.
	let creating = $state(page.url.searchParams.has('new'));
	let starter_id = $state(page.url.searchParams.get('starter') ?? '');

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
		{
			key: 'updated',
			label: table_copy.updated,
			text: (factory) =>
				factory.updated_at ? date_and_time(factory.updated_at) : '',
			sort: (factory) =>
				factory.updated_at ? parse_time(factory.updated_at) : 0,
			class: 'hidden md:table-cell',
			cell_class: 'text-muted-foreground tabular-nums',
		},
	];

	const row_actions = (factory: Factory): RowAction[] => [
		{
			label: factories_copy.open,
			icon: ArrowUpRightIcon,
			run: () => goto(`/factories/${factory.id}`),
		},
		...lifecycle_actions('factory', factory, () =>
			get_factories().refresh(),
		),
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
				<Archive kind="factory" />
				<Button variant="outline" size="sm" href="/factories/teams">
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

{#if data.can_create}
	<NewFactory
		bind:open={creating}
		bind:starter_id
		{models}
		{capabilities}
		{dictation}
		{mentionable}
	/>
{/if}

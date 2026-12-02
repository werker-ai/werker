<script lang="ts">
	import CostsView from '#lib/components/observability/costs/view.svelte';
	import OverviewView from '#lib/components/observability/overview-view.svelte';
	import RangeSelect from '#lib/components/observability/range-select.svelte';
	import RunsView from '#lib/components/observability/runs-view.svelte';
	import ToolsView from '#lib/components/observability/tools-view.svelte';
	import PageHeader from '#lib/components/page/header.svelte';
	import Pending from '#lib/components/page/pending.svelte';
	import ScoresView from '#lib/components/scores/view.svelte';
	import {
		observability_copy as copy,
		product,
		scores_copy,
	} from '#lib/messaging.js';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import {
		observability_ranges,
		type ObservabilityRange,
	} from '@werkerai/domain';
	import * as Tabs from '@werkerai/ui/tabs';

	const tabs = [
		'overview',
		'runs',
		'tools',
		'costs',
		'scores',
	] as const;

	type Tab = (typeof tabs)[number];

	const is_tab = (value: string): value is Tab =>
		tabs.some((tab) => tab === value);

	const is_range = (value: string): value is ObservabilityRange =>
		observability_ranges.some((option) => option.key === value);

	// The tab and range are in the URL, so a link reopens them.
	const tab = $derived.by(() => {
		const asked = page.url.searchParams.get('tab') ?? '';

		return is_tab(asked) ? asked : 'overview';
	});

	const range = $derived.by(() => {
		const asked = page.url.searchParams.get('range') ?? '';

		return is_range(asked) ? asked : '7d';
	});

	// Days are the viewer's own.
	const time_zone = Intl.DateTimeFormat().resolvedOptions().timeZone;

	function show(next: { tab?: string; range?: string }) {
		const url = new URL(page.url.href);

		if (next.tab) url.searchParams.set('tab', next.tab);

		if (next.range) url.searchParams.set('range', next.range);
		void goto(url, {
			replace: true,
			reset: false,
		});
	}
</script>

<svelte:head>
	<title>{copy.title} | {product.name}</title>
</svelte:head>

<div class="flex flex-col gap-6 p-4 md:p-6">
	<PageHeader title={copy.title} description={copy.description}>
		{#snippet actions()}
			<RangeSelect
				bind:value={() => range, (value) => show({ range: value })}
			/>
		{/snippet}
	</PageHeader>

	<Tabs.Root
		value={tab}
		onValueChange={(value) => show({ tab: value })}
	>
		<Tabs.List>
			<Tabs.Trigger value="overview">{copy.tab_overview}</Tabs.Trigger
			>
			<Tabs.Trigger value="runs">{copy.tab_runs}</Tabs.Trigger>
			<Tabs.Trigger value="tools">{copy.tab_tools}</Tabs.Trigger>
			<Tabs.Trigger value="costs">{copy.tab_costs}</Tabs.Trigger>
			<Tabs.Trigger value="scores">{scores_copy.tab}</Tabs.Trigger>
		</Tabs.List>
		<Tabs.Content value="overview" class="pt-2">
			{#if tab === 'overview'}
				<svelte:boundary>
					<OverviewView
						{range}
						{time_zone}
						onshow={(next) => show({ tab: next })}
					/>
					{#snippet pending()}
						<Pending class="h-96" />
					{/snippet}
				</svelte:boundary>
			{/if}
		</Tabs.Content>
		<Tabs.Content value="runs" class="pt-2">
			{#if tab === 'runs'}
				<svelte:boundary>
					<RunsView {range} {time_zone} />
					{#snippet pending()}
						<Pending class="h-96" />
					{/snippet}
				</svelte:boundary>
			{/if}
		</Tabs.Content>
		<Tabs.Content value="tools" class="pt-2">
			{#if tab === 'tools'}
				<svelte:boundary>
					<ToolsView {range} {time_zone} />
					{#snippet pending()}
						<Pending class="h-96" />
					{/snippet}
				</svelte:boundary>
			{/if}
		</Tabs.Content>
		<Tabs.Content value="costs" class="pt-2">
			{#if tab === 'costs'}
				<svelte:boundary>
					<CostsView {range} />
					{#snippet pending()}
						<Pending class="h-96" />
					{/snippet}
				</svelte:boundary>
			{/if}
		</Tabs.Content>
		<Tabs.Content value="scores" class="pt-2">
			{#if tab === 'scores'}
				<svelte:boundary>
					<ScoresView {range} can_edit={page.data.can_edit_scores} />
					{#snippet pending()}
						<Pending class="h-96" />
					{/snippet}
				</svelte:boundary>
			{/if}
		</Tabs.Content>
	</Tabs.Root>
</div>

<script lang="ts">
	import MapSection from '#lib/components/maps/section.svelte';
	import PageHeader from '#lib/components/page-header.svelte';
	import * as Tabs from '#lib/components/ui/tabs/index.js';
	import {
		app_links,
		app_stages,
		workspace_depends_on,
		workspace_runtime_agnostic,
		type WorkspaceName,
	} from '#lib/maps/app-map.js';
	import {
		process_links,
		process_rows,
		process_stages,
	} from '#lib/maps/process-map.js';
	import { maps_copy as copy, product } from '#lib/messaging.js';

	let tab = $state('process');

	const is_workspace = (id: string): id is WorkspaceName =>
		id in copy.workspaces;
</script>

<svelte:head>
	<title>{copy.title} | {product.name}</title>
</svelte:head>

<div class="flex w-full min-w-0 flex-col gap-6 p-4 md:p-6">
	<PageHeader title={copy.title} description={copy.description} />

	<Tabs.Root bind:value={tab}>
		<Tabs.List aria-label={copy.tabs_label}>
			<Tabs.Trigger value="process">{copy.tab_process}</Tabs.Trigger>
			<Tabs.Trigger value="app">{copy.tab_app}</Tabs.Trigger>
		</Tabs.List>
		<!-- Only the open map is drawn: a canvas cannot fit itself to
		     a hidden panel. -->
		<Tabs.Content value="process" class="pt-4">
			{#if tab === 'process'}
				<MapSection
					label={copy.process_label}
					intro={copy.process_intro}
					heading={copy.stages_heading}
					stages={process_stages}
					links={process_links}
					copy={copy.stages}
					rows={process_rows.map((row) => copy.rows[row])}
					link_labels={copy.links}
				/>
			{/if}
		</Tabs.Content>
		<Tabs.Content value="app" class="pt-4">
			{#if tab === 'app'}
				<MapSection
					label={copy.app_label}
					intro={copy.app_intro}
					heading={copy.workspaces_heading}
					stages={app_stages}
					links={app_links}
					copy={copy.workspaces}
					curved
				>
					{#snippet extra(stage)}
						{#if is_workspace(stage.id)}
							{@const imports = workspace_depends_on(stage.id)}
							<div>
								<dt class="text-xs font-medium text-muted-foreground">
									{copy.depends_on}
								</dt>
								<dd class="mt-1 flex flex-wrap gap-1 text-sm">
									{#each imports as name (name)}
										<code
											class="rounded-sm bg-muted px-1.5 py-0.5 text-xs"
										>
											{name}
										</code>
									{:else}
										<span class="text-muted-foreground">
											{copy.depends_on_nothing}
										</span>
									{/each}
								</dd>
							</div>
							{#if workspace_runtime_agnostic(stage.id)}
								<p class="text-xs text-muted-foreground">
									{copy.runtime_agnostic}
								</p>
							{/if}
						{/if}
					{/snippet}
				</MapSection>
			{/if}
		</Tabs.Content>
	</Tabs.Root>
</div>

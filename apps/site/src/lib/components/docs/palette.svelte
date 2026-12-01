<script lang="ts">
	import { doc_path, search_href } from '#lib/docs/links.ts';
	import {
		doc_matches,
		search_docs,
		section_href,
	} from '#lib/docs/search.ts';
	import { doc_search_sections } from '#lib/docs/sections.svelte.ts';
	import type { DocLink } from '#lib/docs/types.ts';
	import { docs_copy } from '#lib/messaging.ts';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import FileTextIcon from '@lucide/svelte/icons/file-text';
	import MoonIcon from '@lucide/svelte/icons/moon';
	import NetworkIcon from '@lucide/svelte/icons/network';
	import SearchIcon from '@lucide/svelte/icons/search';
	import SunIcon from '@lucide/svelte/icons/sun';
	import * as Command from '@werkerai/ui/command';
	import { mode, setMode } from 'mode-watcher';
	import Marked from './marked.svelte';

	type Props = { docs: readonly DocLink[]; open?: boolean };

	let { docs, open = $bindable(false) }: Props = $props();

	const copy = docs_copy.search;
	const most_hits = 8;

	let query = $state('');

	const hits = $derived(
		search_docs(doc_search_sections.all, query, most_hits),
	);

	const matches = $derived(
		docs.filter((doc) => doc_matches(doc, query)),
	);

	const empty_text = $derived.by(() => {
		const { progress } = doc_search_sections;

		if (progress === 'loading') return copy.loading;

		return progress === 'failed' ? copy.failed : copy.empty;
	});

	function go(href: string) {
		open = false;
		query = '';
		void goto(href);
	}

	function on_keydown(event: KeyboardEvent) {
		if (event.key === 'k' && (event.metaKey || event.ctrlKey)) {
			event.preventDefault();
			open = !open;
		}
	}
</script>

<svelte:window onkeydown={on_keydown} />

<Command.Dialog
	bind:open
	shouldFilter={false}
	title={copy.open}
	description={copy.description}
>
	<Command.Input
		bind:value={query}
		placeholder={copy.placeholder}
		{@attach () => void doc_search_sections.load()}
	/>
	<Command.List>
		<Command.Empty>{empty_text}</Command.Empty>
		{#if hits.length > 0}
			<Command.Group heading={copy.sections}>
				{#each hits as { section, excerpt } (section.slug)}
					<Command.Item
						value={`section ${section.slug}`}
						onSelect={() => go(section_href(section, query))}
					>
						<SearchIcon />
						<span class="grid min-w-0">
							<span class="truncate">
								<Marked text={section.title} {query} />
								{#if section.heading}
									› <Marked text={section.heading} {query} />
								{/if}
							</span>
							<span class="truncate text-xs text-muted-foreground">
								<Marked text={excerpt} {query} />
							</span>
						</span>
					</Command.Item>
				{/each}
				<Command.Item
					value="all results"
					onSelect={() => go(search_href(query))}
				>
					<SearchIcon />
					{copy.all}
				</Command.Item>
			</Command.Group>
		{/if}
		{#if matches.length > 0}
			<Command.Group heading={copy.documents}>
				{#each matches as doc (doc.slug)}
					<Command.Item
						value={`doc ${doc.slug}`}
						onSelect={() => go(doc_path(doc.slug))}
					>
						<FileTextIcon />
						<span class="truncate">{doc.title}</span>
					</Command.Item>
				{/each}
			</Command.Group>
		{/if}
		{#if !query.trim()}
			<Command.Separator />
			<Command.Group heading={copy.more}>
				<Command.Item
					value="graph"
					onSelect={() => go(resolve('/docs/graph'))}
				>
					<NetworkIcon />
					{docs_copy.graph.title}
				</Command.Item>
				<Command.Item
					value="theme"
					onSelect={() => {
						setMode(mode.current === 'dark' ? 'light' : 'dark');
						open = false;
					}}
				>
					{#if mode.current === 'dark'}
						<SunIcon />
						{copy.to_light}
					{:else}
						<MoonIcon />
						{copy.to_dark}
					{/if}
				</Command.Item>
			</Command.Group>
		{/if}
	</Command.List>
</Command.Dialog>

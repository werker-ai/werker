<script lang="ts">
	import { doc_path } from '#lib/docs/links.ts';
	import { search_docs, type DocSection } from '#lib/docs/search.ts';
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

	type Props = { docs: readonly DocLink[]; open?: boolean };

	let { docs, open = $bindable(false) }: Props = $props();

	const copy = docs_copy.search;
	const most_hits = 8;

	let query = $state('');
	let sections = $state.raw<readonly DocSection[]>([]);

	let progress = $state<'unread' | 'loading' | 'ready' | 'failed'>(
		'unread',
	);

	const hits = $derived(search_docs(sections, query, most_hits));

	const matches = $derived.by(() => {
		const words = query.trim().toLowerCase();

		return docs.filter((doc) =>
			doc.title.toLowerCase().includes(words),
		);
	});

	const empty_text = $derived.by(() => {
		if (progress === 'loading') return copy.loading;

		return progress === 'failed' ? copy.failed : copy.empty;
	});

	/** The docs' text is read once, the first time it is searched. */
	async function load_sections() {
		if (progress === 'loading' || progress === 'ready') return;
		progress = 'loading';

		try {
			const response = await fetch(resolve('/docs/search.json'));

			if (!response.ok) throw new Error(response.statusText);
			sections = await response.json();
			progress = 'ready';
		} catch {
			progress = 'failed';
		}
	}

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

	const section_href = ({ slug, id }: DocSection) =>
		`${doc_path(slug)}${id ? `#${id}` : ''}`;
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
		{@attach () => void load_sections()}
	/>
	<Command.List>
		<Command.Empty>{empty_text}</Command.Empty>
		{#if hits.length > 0}
			<Command.Group heading={copy.sections}>
				{#each hits as { section, excerpt } (section.slug)}
					<Command.Item
						value={`section ${section.slug}`}
						onSelect={() => go(section_href(section))}
					>
						<SearchIcon />
						<span class="grid min-w-0">
							<span class="truncate">
								{section.title}
								{#if section.heading}› {section.heading}{/if}
							</span>
							<span class="truncate text-xs text-muted-foreground">
								{excerpt}
							</span>
						</span>
					</Command.Item>
				{/each}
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

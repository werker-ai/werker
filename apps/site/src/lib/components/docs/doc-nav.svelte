<script lang="ts">
	import { doc_path } from '#lib/docs/links.ts';
	import type { DocLink } from '#lib/docs/types.ts';
	import { docs_copy } from '#lib/messaging.ts';
	import { resolve } from '$app/paths';
	import NetworkIcon from '@lucide/svelte/icons/network';
	import { Input } from '@werkerai/ui/input';

	type Props = {
		docs: readonly DocLink[];
		/** The path of the page being read. */
		current: string;
		/** Called when a link is followed. */
		onpick?: () => void;
	};

	let { docs, current, onpick }: Props = $props();

	let filter = $state('');

	const shown = $derived.by(() => {
		const words = filter.trim().toLowerCase();

		return docs.filter((doc) =>
			`${doc.title} ${doc.slug}`.toLowerCase().includes(words),
		);
	});

	const link_class =
		'flex items-center gap-2 rounded-md px-2 py-1.5 text-muted-foreground hover:text-foreground aria-[current=page]:bg-accent aria-[current=page]:text-accent-foreground';
</script>

<div class="grid gap-4 text-sm">
	<Input
		bind:value={filter}
		type="search"
		name="filter"
		placeholder={docs_copy.filter}
		aria-label={docs_copy.filter}
	/>
	<nav aria-label={docs_copy.nav_label}>
		<ul class="grid gap-0.5">
			{#each shown as doc (doc.slug)}
				<li>
					<a
						href={doc_path(doc.slug)}
						aria-current={current === doc_path(doc.slug)
							? 'page'
							: undefined}
						class={link_class}
						onclick={onpick}
					>
						{doc.title}
					</a>
				</li>
			{:else}
				<li class="px-2 py-1.5 text-muted-foreground">
					{docs_copy.no_match}
				</li>
			{/each}
			<li class="mt-2 border-t pt-2">
				<a
					href={resolve('/docs/graph')}
					aria-current={current === '/docs/graph'
						? 'page'
						: undefined}
					class={link_class}
					onclick={onpick}
				>
					<NetworkIcon class="size-4" />
					{docs_copy.graph.title}
				</a>
			</li>
		</ul>
	</nav>
</div>

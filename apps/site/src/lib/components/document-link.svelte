<!-- A link in a markdown document. One to another site opens a new tab. -->
<script lang="ts">
	import { docs_copy } from '#lib/messaging.ts';
	import ArrowUpRightIcon from '@lucide/svelte/icons/arrow-up-right';
	import type { HTMLAnchorAttributes } from 'svelte/elements';

	let { href, children, ...rest }: HTMLAnchorAttributes = $props();

	const external = $derived(/^https?:/.test(href ?? ''));
</script>

{#if external}
	<a {...rest} {href} target="_blank" rel="noopener noreferrer">
		{@render children?.()}&NoBreak;<ArrowUpRightIcon
			class="inline size-[0.8em] align-baseline"
			aria-hidden="true"
		/><span class="sr-only">{docs_copy.new_tab}</span>
	</a>
{:else}
	<a {...rest} {href}>{@render children?.()}</a>
{/if}

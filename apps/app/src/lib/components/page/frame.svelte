<!-- A page about one thing: as wide as it reads well, in the middle of a wide screen. -->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { HTMLAttributes } from 'svelte/elements';

	let {
		children,
		width = 'page',
		...rest
	}: Omit<HTMLAttributes<HTMLDivElement>, 'class'> & {
		children: Snippet;
		/**
		 * `narrow`: a column of forms, such as Settings. `full`: dense
		 * data, such as a long table, that uses the whole screen.
		 */
		width?: 'narrow' | 'page' | 'full';
	} = $props();
</script>

<div
	{...rest}
	class={[
		'mx-auto flex w-full min-w-0 flex-col gap-6 p-4 md:p-6',
		width === 'narrow' && 'max-w-4xl',
		width === 'page' && 'max-w-[90rem]',
	]}
>
	{@render children()}
</div>

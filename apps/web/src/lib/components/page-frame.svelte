<!-- A page about one thing: as wide as it reads well, in the middle of a wide screen. -->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { HTMLAttributes } from 'svelte/elements';

	let {
		children,
		...rest
	}: Omit<HTMLAttributes<HTMLDivElement>, 'class'> & {
		children: Snippet;
	} = $props();
</script>

<div
	{...rest}
	class="mx-auto flex w-full max-w-[90rem] min-w-0 flex-col gap-6 p-4 md:p-6"
>
	{@render children()}
</div>

<!-- A member's two-letter mark in its colour (lib/factory/marks.ts). -->
<script lang="ts">
	import type { MemberMark } from '#lib/factory/marks.js';

	let {
		member,
		size = 'md',
	}: {
		member: MemberMark | undefined;
		size?: 'sm' | 'md';
	} = $props();
</script>

<span
	aria-hidden="true"
	class={[
		'inline-grid shrink-0 place-items-center rounded-md font-semibold tracking-tight',
		size === 'sm' ? 'size-4 text-[0.5rem]' : 'size-6 text-[0.625rem]',
		member?.tone.mark ?? 'bg-muted-foreground text-background',
	]}
>
	{member?.mark ?? '?'}
</span>

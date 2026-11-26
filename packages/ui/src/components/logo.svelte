<script lang="ts" module>
	/**
	 * How the mark sits on the page:
	 * - `graphite`: light mark on a graphite tile, last node in the accent.
	 * - `lime`: graphite mark on an accent tile.
	 * - `ink`: one ink, no tile and no accent (the logo sheet's rule for
	 *   light grounds); the last node takes the accent in the dark theme.
	 * - `ring`: one ink, no tile; the last node is a ring.
	 */
	export type LogoVariant = 'graphite' | 'lime' | 'ink' | 'ring';

	const default_variant: LogoVariant = 'graphite';
</script>

<script lang="ts">
	import { cn } from '#lib/utils.js';

	// The wordmark is part of the logo, so the name is set here and not
	// in an app's copy.
	const name = 'Werker';

	type Props = {
		variant?: LogoVariant;
		/** The wordmark beside the mark. */
		wordmark?: boolean;
		class?: string;
	};

	let {
		variant = default_variant,
		wordmark = false,
		class: class_name,
	}: Props = $props();

	const tiled = $derived(
		variant === 'graphite' || variant === 'lime',
	);

	// Five nodes and four handoffs draw the W; the last node is the result.
	const nodes = [
		[6, 12],
		[16, 36],
		[24, 18],
		[32, 36],
	] as const;
</script>

<span class={cn('inline-flex items-center gap-2', class_name)}>
	<span
		class={cn(
			'flex aspect-square size-8 shrink-0 items-center justify-center rounded-lg',
			variant === 'graphite' && 'bg-brand-ground text-brand-ink',
			variant === 'lime' && 'bg-brand text-brand-ground',
			!tiled && 'text-foreground',
		)}
	>
		<svg
			viewBox="0 0 48 48"
			class={tiled ? 'size-5.5' : 'size-8'}
			role="img"
			aria-label={name}
		>
			<polyline
				points="6,12 16,36 24,18 32,36 42,12"
				fill="none"
				stroke="currentColor"
				stroke-width="4.5"
				stroke-linejoin="round"
				stroke-linecap="round"
			/>
			{#each nodes as [x, y] (x)}
				<circle cx={x} cy={y} r="5.5" fill="currentColor" />
			{/each}
			{#if variant === 'ring'}
				<circle
					cx="42"
					cy="12"
					r="4"
					class="fill-background"
					stroke="currentColor"
					stroke-width="3"
				/>
			{:else}
				<circle
					cx="42"
					cy="12"
					r="5.5"
					class={cn(
						variant === 'graphite' && 'fill-brand',
						variant === 'lime' && 'fill-current',
						variant === 'ink' && 'fill-current dark:fill-brand',
					)}
				/>
			{/if}
		</svg>
	</span>
	{#if wordmark}
		<span class="text-lg font-semibold tracking-tighter lowercase">
			{name}
		</span>
	{/if}
</span>

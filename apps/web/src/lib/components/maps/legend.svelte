<script lang="ts">
	import { Toggle } from '#lib/components/ui/toggle/index.js';
	import type { MapKind } from '#lib/maps/types.js';
	import { maps_copy as copy } from '#lib/messaging.js';
	import { kind_dot } from './kind-style.js';

	interface Props {
		/** The kinds on this map, in the order to list them. */
		kinds: readonly MapKind[];
		shown: ReadonlySet<MapKind>;
		ontoggle: (kind: MapKind, on: boolean) => void;
	}

	let { kinds, shown, ontoggle }: Props = $props();
</script>

<div
	class="flex flex-wrap items-center gap-2"
	role="group"
	aria-label={copy.legend}
>
	<span class="text-xs text-muted-foreground">{copy.legend}</span>
	{#each kinds as kind (kind)}
		<Toggle
			size="sm"
			variant="outline"
			class="h-7 gap-1.5 px-2 text-xs"
			aria-label={copy.show(copy.kinds[kind])}
			pressed={shown.has(kind)}
			onPressedChange={(on) => ontoggle(kind, on)}
		>
			<span
				class={['size-2 rounded-full', kind_dot[kind]]}
				aria-hidden="true"
			></span>
			{copy.kinds[kind]}
		</Toggle>
	{/each}
</div>

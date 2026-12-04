<!-- Switches every chart of values per day between areas and bars. -->
<script lang="ts">
	import {
		chart_kind,
		choose_chart_kind,
	} from '#lib/charts/chart-kind.svelte.js';
	import Hint from '#lib/components/hint.svelte';
	import { charts_copy } from '#lib/messaging.js';
	import ChartAreaIcon from '@lucide/svelte/icons/chart-area';
	import ChartColumnIcon from '@lucide/svelte/icons/chart-column';
	import * as ToggleGroup from '@werkerai/ui/toggle-group';

	const kinds = [
		{ value: 'area', label: charts_copy.area, icon: ChartAreaIcon },
		{ value: 'bars', label: charts_copy.bars, icon: ChartColumnIcon },
	];
</script>

<ToggleGroup.Root
	type="single"
	variant="outline"
	size="sm"
	value={chart_kind.current}
	onValueChange={choose_chart_kind}
	aria-label={charts_copy.kind}
>
	{#each kinds as kind (kind.value)}
		<Hint text={kind.label}>
			{#snippet child(props)}
				<ToggleGroup.Item
					{...props}
					value={kind.value}
					aria-label={kind.label}
				>
					<kind.icon />
				</ToggleGroup.Item>
			{/snippet}
		</Hint>
	{/each}
</ToggleGroup.Root>

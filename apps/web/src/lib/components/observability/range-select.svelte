<!-- Ported from my-pi's pi-observability (components/range-select.svelte). -->
<script lang="ts">
	import * as Select from '#lib/components/ui/select/index.js';
	import { observability_copy as copy } from '#lib/messaging.js';
	import CalendarIcon from '@lucide/svelte/icons/calendar';
	import {
		observability_ranges,
		type ObservabilityRange,
	} from '@werkerai/domain';

	let { value = $bindable() }: { value: ObservabilityRange } =
		$props();

	const is_range = (key: string): key is ObservabilityRange =>
		observability_ranges.some((option) => option.key === key);
</script>

<Select.Root
	type="single"
	{value}
	onValueChange={(next) => {
		if (is_range(next)) value = next;
	}}
>
	<Select.Trigger class="w-auto sm:w-44" aria-label={copy.range}>
		<CalendarIcon class="hidden text-muted-foreground sm:block" />
		{copy.ranges[value]}
	</Select.Trigger>
	<Select.Content align="end">
		{#each observability_ranges as option (option.key)}
			<Select.Item
				value={option.key}
				label={copy.ranges[option.key]}
			/>
		{/each}
	</Select.Content>
</Select.Root>

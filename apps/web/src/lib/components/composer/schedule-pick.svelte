<script lang="ts">
	import { picks_copy, schedule_copy } from '#lib/messaging.js';
	import type { PickedSchedule } from '@werkerai/domain';
	import { Button } from '@werkerai/ui/button';
	import * as Field from '@werkerai/ui/field';
	import { Input } from '@werkerai/ui/input';
	import * as Select from '@werkerai/ui/select';

	let {
		schedule,
		time_zone,
		onset,
		oncancel,
	}: {
		/** The schedule picked before, to change; null starts at 09:00 daily. */
		schedule: PickedSchedule | null;
		/** The viewer's zone: the times are in it. */
		time_zone: string;
		onset: (schedule: PickedSchedule) => void;
		oncancel: () => void;
	} = $props();

	const id = $props.id();
	const pad = (value: number) => String(value).padStart(2, '0');
	const default_every: PickedSchedule['every'] = 'day';

	// The fields start from the schedule as it was when this opened.
	// svelte-ignore state_referenced_locally
	let draft = $state({
		every: schedule?.every ?? default_every,
		time: `${pad(schedule?.hour ?? 9)}:${pad(schedule?.minute ?? 0)}`,
		minute: schedule?.minute ?? 0,
		weekday: String(schedule?.weekday ?? 1),
	});

	const within = (value: number, most: number) =>
		Number.isInteger(value) && value >= 0 && value <= most;

	// What the fields say, as a schedule Werker runs: every hour at a
	// minute, every day at a time, or every week on a day at a time.
	const picked = $derived.by((): PickedSchedule | null => {
		const weekday = Number(draft.weekday);

		if (draft.every === 'hour') {
			const minute = Number(draft.minute);

			return within(minute, 59)
				? { every: 'hour', minute, hour: 0, weekday }
				: null;
		}

		const [hour, minute] = draft.time.split(':').map(Number);

		return hour !== undefined &&
			minute !== undefined &&
			within(hour, 23) &&
			within(minute, 59)
			? { every: draft.every, minute, hour, weekday }
			: null;
	});

	function set() {
		if (picked) onset(picked);
	}

	// Enter in a field here sets the schedule; it must not send the
	// description the picker sits in.
	function on_keydown(event: KeyboardEvent) {
		if (event.key === 'Escape') {
			event.preventDefault();
			oncancel();
		}

		if (
			event.key === 'Enter' &&
			event.target instanceof HTMLInputElement &&
			!(event.ctrlKey || event.metaKey)
		) {
			event.preventDefault();
			set();
		}
	}
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<div
	class="grid gap-3 rounded-lg border bg-background p-3"
	role="group"
	aria-labelledby="{id}-title"
	onkeydown={on_keydown}
	data-submit-scope
>
	<p id="{id}-title" class="text-sm font-medium">
		{picks_copy.schedule_title}
	</p>
	<div class="flex flex-wrap items-end gap-3">
		<Field.Field class="w-32">
			<Field.Label>{schedule_copy.every}</Field.Label>
			<Select.Root type="single" bind:value={draft.every}>
				<Select.Trigger aria-label={schedule_copy.every}>
					{schedule_copy.every_label[draft.every]}
				</Select.Trigger>
				<Select.Content>
					{#each ['hour', 'day', 'week'] as const as every (every)}
						<Select.Item
							value={every}
							label={schedule_copy.every_label[every]}
						/>
					{/each}
				</Select.Content>
			</Select.Root>
		</Field.Field>

		{#if draft.every === 'week'}
			<Field.Field class="w-36">
				<Field.Label>{schedule_copy.weekday}</Field.Label>
				<Select.Root type="single" bind:value={draft.weekday}>
					<Select.Trigger aria-label={schedule_copy.weekday}>
						{schedule_copy.weekdays[Number(draft.weekday)]}
					</Select.Trigger>
					<Select.Content>
						{#each schedule_copy.weekdays as weekday, index (weekday)}
							<Select.Item value={String(index)} label={weekday} />
						{/each}
					</Select.Content>
				</Select.Root>
			</Field.Field>
		{/if}

		{#if draft.every === 'hour'}
			<Field.Field class="w-32">
				<Field.Label for="{id}-minute">
					{schedule_copy.minute}
				</Field.Label>
				<Input
					id="{id}-minute"
					type="number"
					min="0"
					max="59"
					bind:value={draft.minute}
				/>
			</Field.Field>
		{:else}
			<Field.Field class="w-32">
				<Field.Label for="{id}-time">
					{schedule_copy.time}
				</Field.Label>
				<Input id="{id}-time" type="time" bind:value={draft.time} />
			</Field.Field>
		{/if}
	</div>
	<p class="text-xs text-muted-foreground">
		{schedule_copy.time_zone(time_zone || 'UTC')}
	</p>
	<div class="flex flex-wrap gap-2">
		<Button
			type="button"
			size="sm"
			disabled={!picked}
			onclick={set}
			data-submit
		>
			{picks_copy.schedule_set}
		</Button>
		<Button
			type="button"
			variant="outline"
			size="sm"
			onclick={oncancel}
		>
			{picks_copy.schedule_cancel}
		</Button>
	</div>
</div>

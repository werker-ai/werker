<script lang="ts">
	import ModelPicker from '#lib/components/model-picker.svelte';
	import * as Alert from '#lib/components/ui/alert/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Field from '#lib/components/ui/field/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import * as Select from '#lib/components/ui/select/index.js';
	import { Switch } from '#lib/components/ui/switch/index.js';
	import { parse_time } from '#lib/duration.js';
	import { schedule_copy } from '#lib/messaging.js';
	import {
		delete_schedule,
		save_schedule,
	} from '#lib/workflows.remote.js';
	import type { RunModel, Schedule } from '@werkerai/domain';

	type Props = {
		target: { workflow_id: string } | { agent_id: string };
		/** The saved schedule; null when there is none yet. */
		schedule: Schedule | null;
		models: readonly RunModel[];
		can_edit: boolean;
	};

	let { target, schedule, models, can_edit }: Props = $props();

	const pad = (value: number) => String(value).padStart(2, '0');

	const default_every: Schedule['every'] = 'day';

	// The fields start from the saved schedule; the parent remounts this
	// form when that changes. A new schedule uses the viewer's time zone.
	// svelte-ignore state_referenced_locally
	let draft = $state({
		enabled: schedule?.enabled ?? true,
		every: schedule?.every ?? default_every,
		time: `${pad(schedule?.hour ?? 9)}:${pad(schedule?.minute ?? 0)}`,
		minute: schedule?.minute ?? 0,
		weekday: String(schedule?.weekday ?? 1),
		model_id: schedule?.model_id ?? models[0]?.id ?? '',
		time_zone:
			schedule?.time_zone ??
			Intl.DateTimeFormat().resolvedOptions().timeZone,
	});

	let pending = $state<'save' | 'remove' | null>(null);
	let failure = $state('');

	const model_offered = $derived(
		models.some((model) => model.id === draft.model_id),
	);

	async function perform(
		action: 'save' | 'remove',
		work: () => Promise<void>,
	) {
		pending = action;
		failure = '';

		try {
			await work();
		} catch (error) {
			failure =
				error instanceof Error ? error.message : String(error);
		} finally {
			pending = null;
		}
	}

	const save = () =>
		perform('save', () => {
			const [hour, minute] = draft.time.split(':').map(Number);
			const hourly = draft.every === 'hour';

			return save_schedule({
				target,
				model_id: draft.model_id,
				every: draft.every,
				// Every hour uses only the minute past the hour.
				minute: hourly ? Number(draft.minute) : (minute ?? 0),
				hour: hourly ? 0 : (hour ?? 9),
				weekday: Number(draft.weekday),
				time_zone: draft.time_zone,
				enabled: draft.enabled,
			});
		});

	const date_time = (value: string) =>
		new Date(parse_time(value)).toLocaleString(undefined, {
			dateStyle: 'medium',
			timeStyle: 'short',
		});
</script>

<form
	class="grid gap-4"
	onsubmit={(event) => {
		event.preventDefault();
		void save();
	}}
>
	{#if failure}
		<Alert.Root variant="destructive">
			<Alert.Description>{failure}</Alert.Description>
		</Alert.Root>
	{/if}
	{#if schedule?.last_error}
		<Alert.Root variant="destructive">
			<Alert.Title>{schedule_copy.last_error}</Alert.Title>
			<Alert.Description class="wrap-anywhere">
				{schedule.last_error}
			</Alert.Description>
		</Alert.Root>
	{/if}

	<fieldset class="grid gap-4" disabled={!can_edit}>
		<div class="flex flex-wrap items-end gap-3">
			<Field.Field class="w-36">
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
				<Field.Field class="w-40">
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
				<Field.Field class="w-36">
					<Field.Label for="schedule-minute">
						{schedule_copy.minute}
					</Field.Label>
					<Input
						id="schedule-minute"
						type="number"
						min="0"
						max="59"
						bind:value={draft.minute}
					/>
				</Field.Field>
			{:else}
				<Field.Field class="w-36">
					<Field.Label for="schedule-time">
						{schedule_copy.time}
					</Field.Label>
					<Input
						id="schedule-time"
						type="time"
						required
						bind:value={draft.time}
					/>
				</Field.Field>
			{/if}

			<Field.Field class="w-auto">
				<Field.Label>{schedule_copy.model}</Field.Label>
				<ModelPicker
					{models}
					value={draft.model_id}
					variant="outline"
					onselect={(id) => (draft.model_id = id)}
				/>
			</Field.Field>
		</div>

		<p class="text-sm text-muted-foreground">
			{schedule_copy.time_zone(draft.time_zone)}
		</p>

		<label class="flex items-center gap-3 text-sm">
			<Switch bind:checked={draft.enabled} />
			{schedule_copy.enabled}
		</label>
	</fieldset>

	{#if schedule}
		<dl
			class="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-sm"
		>
			<dt class="text-muted-foreground">{schedule_copy.next}</dt>
			<dd>
				{schedule.next_run_at
					? date_time(schedule.next_run_at)
					: schedule_copy.paused}
			</dd>
			{#if schedule.last_run_at}
				<dt class="text-muted-foreground">{schedule_copy.last}</dt>
				<dd>
					{#if schedule.last_run_id}
						<a
							class="underline-offset-4 hover:underline"
							href="/runs/{schedule.last_run_id}"
						>
							{date_time(schedule.last_run_at)}
						</a>
					{:else}
						{date_time(schedule.last_run_at)}
					{/if}
				</dd>
			{/if}
		</dl>
	{/if}

	{#if can_edit}
		<div class="flex flex-wrap items-center gap-2">
			<Button
				type="submit"
				size="sm"
				disabled={pending !== null || !model_offered}
			>
				{pending === 'save'
					? schedule_copy.saving
					: schedule_copy.save}
			</Button>
			{#if schedule}
				<Button
					type="button"
					variant="outline"
					size="sm"
					disabled={pending !== null}
					onclick={() =>
						perform('remove', () => delete_schedule(target))}
				>
					{pending === 'remove'
						? schedule_copy.removing
						: schedule_copy.remove}
				</Button>
			{/if}
			{#if !model_offered}
				<span class="text-sm text-muted-foreground">
					{schedule_copy.choose_model}
				</span>
			{/if}
		</div>
	{/if}
</form>

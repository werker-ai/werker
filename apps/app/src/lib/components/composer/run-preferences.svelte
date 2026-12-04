<script lang="ts">
	import SettingRow from '#lib/components/page/setting-row.svelte';
	import { failure_message } from '#lib/failure-message.js';
	import { membership_key } from '#lib/load-keys.js';
	import { settings_copy as copy } from '#lib/messaging.js';
	import { save_run_preferences } from '#lib/remote/run-preferences.remote.js';
	import { get_run_models } from '#lib/remote/runs.remote.js';
	import { invalidate } from '$app/navigation';
	import type { RunPreferences } from '@werkerai/domain';
	import { Button } from '@werkerai/ui/button';
	import * as Card from '@werkerai/ui/card';
	import * as Select from '@werkerai/ui/select';
	import { Switch } from '@werkerai/ui/switch';

	let { preferences }: { preferences?: RunPreferences | undefined } =
		$props();

	const models = $derived(await get_run_models());

	const options = $derived(
		models.map(({ id, label }) => ({ id, label })),
	);

	const run_options = $derived([
		{ id: 'default', label: copy.last_model },
		...options,
	]);

	const plan_options = $derived([
		{ id: 'default', label: copy.inherit },
		{ id: 'run', label: copy.same },
		...options,
	]);

	let run = $derived(
		run_options.find((o) => o.id === preferences?.new_run_model)
			?.id ?? 'default',
	);

	let planner = $derived(
		plan_options.find((o) => o.id === preferences?.new_planning_model)
			?.id ?? 'default',
	);

	let voice = $derived(!preferences?.hide_dictation);
	let pending = $state(false);
	let message = $state('');

	async function save() {
		pending = true;
		message = '';

		try {
			await save_run_preferences({
				new_run_model: run === 'default' ? null : run,
				new_planning_model: planner === 'default' ? null : planner,
				hide_dictation: !voice,
			});
			await invalidate(membership_key);
			message = copy.saved_defaults;
		} catch (error) {
			message = failure_message(error);
		} finally {
			pending = false;
		}
	}
</script>

{#snippet picker(
	id: string,
	label: string,
	value: string,
	items: { id: string; label: string }[],
	choose: (id: string) => void,
)}
	<SettingRow {id} title={label}>
		{#snippet control()}
			<Select.Root
				type="single"
				{value}
				onValueChange={(next) => {
					if (next) {
						choose(next);
						message = '';
					}
				}}
				disabled={pending}
			>
				<Select.Trigger aria-labelledby={id} class="w-full sm:w-64">
					<span class="truncate">
						{items.find((o) => o.id === value)?.label}
					</span>
				</Select.Trigger>
				<Select.Content>
					{#each items as item (item.id)}
						<Select.Item value={item.id} label={item.label} />
					{/each}
				</Select.Content>
			</Select.Root>
		{/snippet}
	</SettingRow>
{/snippet}

<Card.Root>
	<Card.Header>
		<Card.Title>{copy.run_preferences}</Card.Title>
		<Card.Description>{copy.new_description}</Card.Description>
	</Card.Header>
	<Card.Content class="grid divide-y px-0">
		{@render picker(
			'run-model',
			copy.run_model,
			run,
			run_options,
			(id) => (run = id),
		)}
		{@render picker(
			'planning-model',
			copy.planner,
			planner,
			plan_options,
			(id) => (planner = id),
		)}
		<SettingRow id="show-dictation" title={copy.dictation}>
			{#snippet control()}
				<Switch
					aria-labelledby="show-dictation"
					checked={voice}
					disabled={pending}
					onCheckedChange={(next) => {
						voice = next;
						message = '';
					}}
				/>
			{/snippet}
		</SettingRow>
	</Card.Content>
	<Card.Footer class="flex-wrap gap-3 border-t">
		<Button size="sm" onclick={save} disabled={pending}>
			{copy.save_defaults}
		</Button>
		<span class="text-sm" role="status">{message}</span>
	</Card.Footer>
</Card.Root>

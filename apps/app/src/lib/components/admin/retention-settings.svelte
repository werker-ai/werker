<script lang="ts">
	import { failure_message } from '#lib/failure-message.js';
	import { retention_copy as copy } from '#lib/messaging.js';
	import { slide_open } from '#lib/motion.js';
	import {
		get_retention,
		save_retention,
	} from '#lib/remote/retention.remote.js';
	import {
		retention_defaults,
		type RetentionSettings,
	} from '@werkerai/domain';
	import { parse_retention_days } from '@werkerai/rules';
	import * as Alert from '@werkerai/ui/alert';
	import { Button } from '@werkerai/ui/button';
	import * as Card from '@werkerai/ui/card';
	import * as Field from '@werkerai/ui/field';
	import { Input } from '@werkerai/ui/input';
	import { untrack } from 'svelte';
	import { toast } from 'svelte-sonner';

	const keys = [
		'keep_run_detail_days',
		'keep_audit_days',
		'keep_ended_items_days',
	] as const;

	type Draft = Record<(typeof keys)[number], string>;

	const saved = $derived(await get_retention());

	// Typed as text: an empty field keeps for ever.
	const as_text = (settings: RetentionSettings): Draft => ({
		keep_run_detail_days:
			settings.keep_run_detail_days?.toString() ?? '',
		keep_audit_days: settings.keep_audit_days?.toString() ?? '',
		keep_ended_items_days:
			settings.keep_ended_items_days?.toString() ?? '',
	});

	let draft = $state(untrack(() => as_text(saved)));
	let saving = $state(false);
	let problem = $state<string | null>(null);

	const parsed = $derived({
		keep_run_detail_days: parse_retention_days(
			draft.keep_run_detail_days,
		),
		keep_audit_days: parse_retention_days(draft.keep_audit_days),
		keep_ended_items_days: parse_retention_days(
			draft.keep_ended_items_days,
		),
	});

	const problem_of = (key: (typeof keys)[number]) => {
		const result = parsed[key];

		return result.ok ? null : result.problem;
	};

	const days_of = (key: (typeof keys)[number]) => {
		const result = parsed[key];

		return result.ok ? result.days : null;
	};

	const all_valid = $derived(keys.every((key) => parsed[key].ok));

	const changed = $derived(
		keys.some((key) => days_of(key) !== saved[key]),
	);

	async function save() {
		saving = true;
		problem = null;

		try {
			await save_retention({
				keep_run_detail_days: days_of('keep_run_detail_days'),
				keep_audit_days: days_of('keep_audit_days'),
				keep_ended_items_days: days_of('keep_ended_items_days'),
			});
			draft = as_text(await get_retention());
			toast.success(copy.saved);
		} catch (failure) {
			problem = failure_message(failure);
		} finally {
			saving = false;
		}
	}
</script>

<Card.Root class="max-w-3xl" data-submit-scope>
	<Card.Header>
		<Card.Title>{copy.title}</Card.Title>
		<Card.Description>{copy.description}</Card.Description>
	</Card.Header>
	<Card.Content class="grid gap-5">
		<Field.Group>
			{#each keys as key (key)}
				<Field.Field
					data-invalid={problem_of(key) ? true : undefined}
				>
					<Field.Label for="retention-{key}">
						{copy.fields[key].label}
					</Field.Label>
					<div class="flex items-center gap-2">
						<Input
							id="retention-{key}"
							class="max-w-40"
							inputmode="numeric"
							placeholder={copy.placeholder}
							bind:value={draft[key]}
							aria-invalid={problem_of(key) ? true : undefined}
						/>
						<span class="text-sm text-muted-foreground">
							{copy.days}
						</span>
					</div>
					<Field.Description>
						{copy.fields[key].description}
						{copy.default_note(retention_defaults[key])}
					</Field.Description>
					{#if problem_of(key)}
						<div transition:slide_open>
							<Field.Error>{problem_of(key)}</Field.Error>
						</div>
					{/if}
				</Field.Field>
			{/each}
		</Field.Group>

		{#if problem}
			<Alert.Root variant="destructive">
				<Alert.Description>{problem}</Alert.Description>
			</Alert.Root>
		{/if}
		<div>
			<Button
				disabled={saving || !changed || !all_valid}
				onclick={save}
				data-submit
			>
				{saving ? copy.saving : copy.save}
			</Button>
		</div>
	</Card.Content>
</Card.Root>

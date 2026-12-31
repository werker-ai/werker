<script lang="ts">
	import { failure_message } from '#lib/failure-message.js';
	import { scores_copy as copy } from '#lib/messaging.js';
	import {
		score_scope_kinds,
		type ScoreDefinition,
		type ScoreDefinitionInput,
		type ScoreScopeKind,
	} from '@werkerai/domain';
	import { score_text_limits } from '@werkerai/rules';
	import * as Alert from '@werkerai/ui/alert';
	import { Button } from '@werkerai/ui/button';
	import * as Field from '@werkerai/ui/field';
	import { Input } from '@werkerai/ui/input';
	import * as Select from '@werkerai/ui/select';
	import { Switch } from '@werkerai/ui/switch';
	import { Textarea } from '@werkerai/ui/textarea';

	type Target = { id: string; name: string };

	/** Adds a score definition, or edits or switches off one. */
	let {
		definition,
		targets,
		onsave,
		oncancel,
	}: {
		/** The definition to edit; null to add one. */
		definition: ScoreDefinition | null;
		/** What a score can be about, by kind. */
		targets: Record<
			Exclude<ScoreScopeKind, 'all'>,
			readonly Target[]
		>;
		onsave: (input: ScoreDefinitionInput) => Promise<void>;
		oncancel: () => void;
	} = $props();

	const all_runs: ScoreScopeKind = 'all';

	// The fields start from the definition; the parent remounts this
	// form for another one.
	// svelte-ignore state_referenced_locally
	let draft = $state({
		name: definition?.name ?? '',
		question: definition?.question ?? '',
		scope_kind: definition?.scope_kind ?? all_runs,
		scope_id: definition?.scope_id ?? '',
		sample_percent: definition?.sample_percent ?? 100,
		enabled: definition?.enabled ?? true,
		include_trace: definition?.include_trace ?? false,
	});

	let pending = $state(false);
	let failure = $state('');

	const options = $derived(
		draft.scope_kind === 'all' ? [] : targets[draft.scope_kind],
	);

	const chosen = $derived(
		options.find((option) => option.id === draft.scope_id),
	);

	const ready = $derived(
		draft.name.trim() !== '' &&
			draft.question.trim() !== '' &&
			(draft.scope_kind === 'all' || chosen !== undefined),
	);

	async function save(event: SubmitEvent) {
		event.preventDefault();
		pending = true;
		failure = '';

		try {
			await onsave({
				name: draft.name,
				question: draft.question,
				scope_kind: draft.scope_kind,
				scope_id: draft.scope_kind === 'all' ? null : draft.scope_id,
				sample_percent: Number(draft.sample_percent),
				enabled: draft.enabled,
				include_trace: draft.include_trace,
			});
		} catch (cause) {
			failure = failure_message(cause);
		} finally {
			pending = false;
		}
	}
</script>

<form class="grid gap-4" onsubmit={save}>
	{#if failure}
		<Alert.Root variant="destructive">
			<Alert.Description>{failure}</Alert.Description>
		</Alert.Root>
	{/if}
	<Field.Group>
		<Field.Field>
			<Field.Label for="score-name">{copy.name}</Field.Label>
			<Input
				id="score-name"
				maxlength={score_text_limits.name}
				bind:value={draft.name}
			/>
		</Field.Field>
		<Field.Field>
			<Field.Label for="score-question">{copy.question}</Field.Label>
			<Textarea
				id="score-question"
				rows={4}
				maxlength={score_text_limits.question}
				bind:value={draft.question}
			/>
			<Field.Description>{copy.question_hint}</Field.Description>
		</Field.Field>
		<div class="flex flex-wrap items-start gap-3">
			<Field.Field class="w-44">
				<Field.Label>{copy.scope_label}</Field.Label>
				<Select.Root
					type="single"
					bind:value={
						() => draft.scope_kind,
						(next) => {
							draft.scope_kind = next;
							draft.scope_id = '';
						}
					}
				>
					<Select.Trigger aria-label={copy.scope_label}>
						{copy.scope[draft.scope_kind]}
					</Select.Trigger>
					<Select.Content>
						{#each score_scope_kinds as kind (kind)}
							<Select.Item value={kind} label={copy.scope[kind]} />
						{/each}
					</Select.Content>
				</Select.Root>
			</Field.Field>
			{#if draft.scope_kind !== 'all'}
				<Field.Field class="min-w-44 flex-1">
					<Field.Label>{copy.target[draft.scope_kind]}</Field.Label>
					<Select.Root type="single" bind:value={draft.scope_id}>
						<Select.Trigger
							aria-label={copy.target[draft.scope_kind]}
							disabled={options.length === 0}
						>
							{chosen?.name ??
								(options.length === 0
									? copy.no_targets
									: copy.choose_target)}
						</Select.Trigger>
						<Select.Content>
							{#each options as option (option.id)}
								<Select.Item value={option.id} label={option.name} />
							{/each}
						</Select.Content>
					</Select.Root>
				</Field.Field>
			{/if}
		</div>
		<Field.Field class="w-44">
			<Field.Label for="score-sample">
				{copy.sample_label}
			</Field.Label>
			<Input
				id="score-sample"
				type="number"
				min="0"
				max="100"
				step="1"
				required
				bind:value={draft.sample_percent}
			/>
			<Field.Description>{copy.sample_hint}</Field.Description>
		</Field.Field>
		<Field.Field>
			<label class="flex items-center gap-3 text-sm">
				<Switch bind:checked={draft.include_trace} />
				{copy.include_trace}
			</label>
			<Field.Description>{copy.include_trace_hint}</Field.Description>
		</Field.Field>
		<label class="flex items-center gap-3 text-sm">
			<Switch bind:checked={draft.enabled} />
			{copy.enabled}
		</label>
	</Field.Group>
	<div class="flex items-center justify-end gap-2">
		<Button type="button" variant="ghost" onclick={oncancel}>
			{copy.cancel}
		</Button>
		<Button type="submit" disabled={pending || !ready}>
			{pending ? copy.saving : copy.save}
		</Button>
	</div>
</form>

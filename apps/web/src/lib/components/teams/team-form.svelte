<!-- A team's name and one line of what it is for, as a new team is added or a team is renamed in a small popover. -->
<script lang="ts">
	import { team_text_limits } from '#lib/factory/board/problems.js';
	import { team_board_copy as copy } from '#lib/messaging.js';
	import { Button } from '@werkerai/ui/button';
	import * as Field from '@werkerai/ui/field';
	import { Input } from '@werkerai/ui/input';
	import { Textarea } from '@werkerai/ui/textarea';
	import { untrack } from 'svelte';

	type TeamText = { name: string; purpose: string };

	let {
		value,
		label,
		submit,
		cancel,
	}: {
		value: TeamText;
		/** The submit button: Add or Save. */
		label: string;
		submit: (team: TeamText) => void;
		cancel: () => void;
	} = $props();

	const id = $props.id();
	let name = $state(untrack(() => value.name));
	let purpose = $state(untrack(() => value.purpose));
</script>

<form
	class="grid min-w-0 gap-3 text-sm"
	novalidate
	onsubmit={(event) => {
		event.preventDefault();
		submit({ name, purpose });
	}}
>
	<Field.Field>
		<Field.Label for="{id}-name">{copy.team_name}</Field.Label>
		<Input
			id="{id}-name"
			autocomplete="off"
			maxlength={team_text_limits.name}
			bind:value={name}
		/>
	</Field.Field>
	<Field.Field>
		<Field.Label for="{id}-purpose">{copy.team_purpose}</Field.Label>
		<Textarea
			id="{id}-purpose"
			class="field-sizing-content max-h-32 min-h-14"
			maxlength={team_text_limits.purpose}
			bind:value={purpose}
		/>
	</Field.Field>
	<div class="flex justify-end gap-2">
		<Button type="button" variant="ghost" size="sm" onclick={cancel}>
			{copy.cancel}
		</Button>
		<Button type="submit" size="sm" disabled={!name.trim()}>
			{label}
		</Button>
	</div>
</form>

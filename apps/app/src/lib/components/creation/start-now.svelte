<script lang="ts">
	import Hint from '#lib/components/hint.svelte';
	import { shaping_copy } from '#lib/messaging.js';
	import { answer_creation } from '#lib/remote/runs.remote.js';
	import ZapIcon from '@lucide/svelte/icons/zap';
	import { Button } from '@werkerai/ui/button';

	let {
		answering,
		briefed,
		card,
		form_id,
		queued,
		onpress,
	}: {
		/** The card shown is the questions, submitted unfinished. */
		answering: boolean;
		/** Creation stopped with a brief to decide on. */
		briefed: boolean;
		/** Keys the card's form. */
		card: string;
		form_id: string;
		/** Pressed while creation was working, and not sent yet. */
		queued: boolean;
		/** `submits`: the press submits the card shown. */
		onpress: (submits: boolean) => void;
	} = $props();

	const submitting = $derived(answering || briefed);

	// The question card's own form field for how the person continued,
	// so "just do it now" beside the stages can submit that form.
	const start_field = $derived(
		answer_creation.for(card).fields.decision,
	);
</script>

<Hint text={shaping_copy.start_now_hint}>
	{#snippet child(props)}
		<Button
			{...props}
			{...answering ? start_field.as('submit', 'start') : {}}
			type={submitting ? 'submit' : 'button'}
			form={submitting ? form_id : undefined}
			formnovalidate={answering}
			variant="outline"
			size="sm"
			aria-pressed={submitting ? undefined : queued}
			onclick={(event) => {
				props.onclick?.(event);
				onpress(submitting);
			}}
		>
			<ZapIcon />{!submitting && queued
				? shaping_copy.start_queued
				: shaping_copy.start_now}
		</Button>
	{/snippet}
</Hint>

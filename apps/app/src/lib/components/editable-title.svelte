<!-- One line of text, such as a title or a description, that becomes an input when clicked: Enter or leaving it saves, Escape cancels. Without `editable` it is plain text. -->
<script lang="ts">
	import Hint from '#lib/components/hint.svelte';
	import { tick } from 'svelte';

	let {
		value,
		save,
		label,
		editable = true,
		required = false,
		placeholder = '',
		class: classes = '',
	}: {
		value: string;
		save: (next: string) => Promise<void> | void;
		/** What the input is called; the text's tooltip. */
		label: string;
		editable?: boolean;
		/** Empty is not saved, as for a name. */
		required?: boolean;
		/** Shown when the value is empty. */
		placeholder?: string;
		class?: string;
	} = $props();

	let editing = $state(false);
	let draft = $state('');

	// The saved text, shown until the new value arrives.
	let saving = $state<string>();
	let button = $state<HTMLButtonElement>();

	const shown = $derived(saving ?? value);

	function start() {
		draft = value;
		editing = true;
	}

	async function close(refocus: boolean) {
		editing = false;

		if (refocus) {
			await tick();
			button?.focus();
		}
	}

	async function commit(refocus: boolean) {
		if (!editing) return;

		const next = draft.trim();

		void close(refocus);

		if (next === value.trim() || (required && !next)) return;

		saving = next;

		try {
			await save(next);
		} finally {
			saving = undefined;
		}
	}
</script>

{#if editing}
	<!-- svelte-ignore a11y_autofocus: it opens because it was clicked. -->
	<input
		class={[
			'-mx-1 field-sizing-content max-w-full min-w-24 rounded bg-transparent px-1 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50',
			classes,
		]}
		aria-label={label}
		autocomplete="off"
		autofocus
		{placeholder}
		bind:value={draft}
		onfocus={(event) => event.currentTarget.select()}
		onblur={() => commit(false)}
		onkeydown={(event) => {
			if (event.key === 'Enter') {
				event.preventDefault();
				void commit(true);
			} else if (event.key === 'Escape') {
				event.preventDefault();
				event.stopPropagation();
				void close(true);
			}
		}}
	/>
{:else if editable}
	<Hint text={label}>
		{#snippet child(props)}
			<button
				{...props}
				bind:this={button}
				type="button"
				class={[
					'-mx-1 cursor-text rounded px-1 text-start hover:bg-muted/60 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none',
					!shown && 'text-muted-foreground',
					classes,
				]}
				onclick={(event) => {
					props.onclick?.(event);
					start();
				}}
			>
				{shown || placeholder}
			</button>
		{/snippet}
	</Hint>
{:else}
	<span class={classes}>{shown || placeholder}</span>
{/if}

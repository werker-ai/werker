<script lang="ts">
	import { waiting_list_copy } from '#lib/messaging.ts';
	import { confirm } from '#lib/waiting-list.remote.ts';
	import { token_in, type ConfirmResult } from '#lib/waiting-list.ts';
	import { goto } from '$app/navigation';
	import { Button } from '@werkerai/ui/button';
	import * as Dialog from '@werkerai/ui/dialog';
	import { onMount } from 'svelte';

	/**
	 * Opens over the landing page when it was reached from an emailed
	 * link. A button confirms, so a program that opens links does not.
	 */
	const copy = waiting_list_copy.dialog;

	/** How long the answer shows before the dialog closes itself. */
	const close_ms = 4000;

	// The token is in the hash, which is never sent to a server.
	let token = $state<string | null>(null);
	let working = $state(false);
	let answer = $state<ConfirmResult | null>(null);

	const read_hash = () => {
		const found = token_in(location.hash);

		if (!found) return;
		answer = null;
		token = found;
	};

	onMount(read_hash);

	function close() {
		if (!token) return;
		token = null;
		// The link is used: it does not stay in the address.
		void goto(location.pathname, { shallow: true, replace: true });
	}

	async function act() {
		const using = token;

		if (!using) return;
		working = true;
		answer = await confirm(using).catch(() => 'failed' as const);
		working = false;

		if (answer === 'done')
			setTimeout(() => {
				if (token === using) close();
			}, close_ms);
	}
</script>

<svelte:window onhashchange={read_hash} />

<Dialog.Root
	bind:open={() => token !== null, (open) => !open && close()}
>
	<Dialog.Content class="sm:max-w-md">
		<Dialog.Header>
			<Dialog.Title>
				{#if answer === 'done'}
					{copy.done_title}
				{:else if answer === 'old_link'}
					{copy.old_title}
				{:else}
					{copy.title}
				{/if}
			</Dialog.Title>
			<Dialog.Description role="status">
				{#if answer === 'done'}
					{copy.done}
				{:else if answer === 'old_link'}
					{copy.old}
				{:else if answer}
					{waiting_list_copy.results[answer]}
				{:else}
					{copy.lead}
				{/if}
			</Dialog.Description>
		</Dialog.Header>
		{#if answer === 'old_link'}
			<Button href="#waiting-list" onclick={() => (token = null)}>
				{copy.join_again}
			</Button>
		{:else if answer !== 'done'}
			<Button disabled={working} onclick={act}>
				{working ? copy.confirming : copy.confirm}
			</Button>
		{/if}
	</Dialog.Content>
</Dialog.Root>

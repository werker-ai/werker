<script lang="ts">
	import { send_test_email } from '#lib/remote/email.remote.js';
	import { failure_message } from '#lib/failure-message.js';
	import { email_copy as copy } from '#lib/messaging.js';
	import { slide_open } from '#lib/motion.js';
	import * as Alert from '@werkerai/ui/alert';
	import { Button } from '@werkerai/ui/button';
	import * as Card from '@werkerai/ui/card';
	import * as Field from '@werkerai/ui/field';
	import { Input } from '@werkerai/ui/input';
	import { untrack } from 'svelte';

	/** Sends one email with the saved settings and says how it went. */
	let { email }: { email: string } = $props();

	let to = $state(untrack(() => email));
	let sending = $state(false);
	let sent_to = $state<string | null>(null);
	let problem = $state<string | null>(null);

	async function send() {
		sending = true;
		sent_to = null;
		problem = null;

		try {
			await send_test_email(to);
			sent_to = to;
		} catch (failure) {
			problem = failure_message(failure);
		} finally {
			sending = false;
		}
	}
</script>

<Card.Root data-submit-scope>
	<Card.Header>
		<Card.Title>{copy.test_title}</Card.Title>
		<Card.Description>{copy.test_description}</Card.Description>
	</Card.Header>
	<Card.Content class="grid gap-4">
		<div class="flex flex-wrap items-end gap-3">
			<Field.Field class="w-80 max-w-full">
				<Field.Label for="email-test-to">{copy.test_to}</Field.Label>
				<Input id="email-test-to" type="email" bind:value={to} />
			</Field.Field>
			<Button
				disabled={sending || !to.trim()}
				onclick={send}
				data-submit
			>
				{sending ? copy.test_sending : copy.test_send}
			</Button>
		</div>
		{#if problem}
			<div transition:slide_open>
				<Alert.Root variant="destructive">
					<Alert.Description>{problem}</Alert.Description>
				</Alert.Root>
			</div>
		{:else if sent_to}
			<p class="text-sm text-success" transition:slide_open>
				{copy.test_sent(sent_to)}
			</p>
		{/if}
	</Card.Content>
</Card.Root>

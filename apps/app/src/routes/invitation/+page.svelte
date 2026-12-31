<script lang="ts">
	import { invite_copy as copy } from '#lib/messaging/invitations.js';
	import { page } from '$app/state';
	import { Button } from '@werkerai/ui/button';
	import * as Card from '@werkerai/ui/card';
	import * as Field from '@werkerai/ui/field';
	import { Input } from '@werkerai/ui/input';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const invite = $derived(data.invitation);
</script>

<svelte:head>
	<title>{copy.title} | Werker</title>
	<meta name="robots" content="noindex" />
</svelte:head>
<main
	class="mx-auto grid min-h-[75dvh] max-w-md content-center px-6 py-12"
>
	<Card.Root>
		<Card.Header>
			<Card.Title><h1>{copy.title}</h1></Card.Title>
		</Card.Header>
		<Card.Content class="grid gap-4">
			{#if invite}
				<p>
					{copy.summary(invite.email, invite.workspace, invite.role)}
				</p>
				{#if
					data.signed_in &&
					data.signed_in.toLowerCase() !== invite.email
				}
					<p>{copy.wrong}</p>
				{:else if invite.existing && !data.signed_in}
					<Button
						href={
							'/sign-in?next=' +
							encodeURIComponent(page.url.pathname + page.url.search)
						}
					>
						{copy.sign_in}
					</Button>
				{:else}
					<form method="POST" class="grid gap-4">
						{#if !invite.existing}
							<Field.Field>
								<Field.Label for="password">
									{copy.password}
								</Field.Label><Input
									id="password"
									name="password"
									type="password"
									autocomplete="new-password"
									required
								/>
							</Field.Field>
						{/if}
						{#if form?.problem}<p role="alert">{form.problem}</p>{/if}
						<Button type="submit">{copy.accept}</Button>
					</form>
				{/if}
			{:else}
				<p>{copy.unavailable}</p>
			{/if}
		</Card.Content>
	</Card.Root>
</main>

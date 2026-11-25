<script lang="ts">
	import { sign_in_schema } from '#lib/auth-schemas.js';
	import { sign_in } from '#lib/auth.remote.js';
	import Logo from '#lib/components/logo.svelte';
	import * as Alert from '#lib/components/ui/alert/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Card from '#lib/components/ui/card/index.js';
	import * as Field from '#lib/components/ui/field/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import { product, sign_in_copy } from '#lib/messaging.js';
	import { page } from '$app/state';

	// The same valibot schema the server uses, run in the browser first.
	const sign_in_form = sign_in.preflight(sign_in_schema);
	const { email, _password, next } = sign_in_form.fields;

	// Shows a field's issues once it has been edited and left, or after
	// a submit (remote forms track both).
	const check = () => sign_in_form.validate({ preflightOnly: true });
</script>

<svelte:head>
	<title>{sign_in_copy.title} | {product.name}</title>
</svelte:head>

<main
	class="mx-auto grid min-h-[75dvh] max-w-md content-center gap-8 px-6 py-12"
>
	<Logo wordmark class="justify-self-center" />
	<Card.Root>
		<Card.Header>
			<Card.Title>
				<h1 class="text-2xl">{sign_in_copy.title}</h1>
			</Card.Title>
		</Card.Header>
		<Card.Content>
			<form
				novalidate
				{...sign_in_form}
				oninput={check}
				onfocusout={check}
			>
				<input
					{...next.as(
						'hidden',
						page.url.searchParams.get('next') ?? '',
					)}
				/>
				<Field.Group>
					<!-- Wrong credentials and other form-level issues. -->
					{#each sign_in_form.fields.issues() ?? [] as issue, index (index)}
						<Alert.Root variant="destructive">
							<Alert.Description>{issue.message}</Alert.Description>
						</Alert.Root>
					{/each}
					<Field.Field
						data-invalid={email.issues()?.length ? true : undefined}
					>
						<Field.Label for="email">{sign_in_copy.email}</Field.Label
						>
						<Input
							id="email"
							autocomplete="email"
							aria-describedby={email.issues()?.length
								? 'email-error'
								: undefined}
							{...email.as('email')}
						/>
						<Field.Error
							id="email-error"
							errors={email.issues()?.slice(0, 1)}
						/>
					</Field.Field>
					<Field.Field
						data-invalid={_password.issues()?.length
							? true
							: undefined}
					>
						<Field.Label for="password">
							{sign_in_copy.password}
						</Field.Label>
						<Input
							id="password"
							autocomplete="current-password"
							aria-describedby={_password.issues()?.length
								? 'password-error'
								: undefined}
							{..._password.as('password')}
						/>
						<Field.Error
							id="password-error"
							errors={_password.issues()?.slice(0, 1)}
						/>
					</Field.Field>
					<Button type="submit" disabled={sign_in_form.pending > 0}>
						{sign_in_form.pending > 0
							? sign_in_copy.submitting
							: sign_in_copy.submit}
					</Button>
				</Field.Group>
			</form>
		</Card.Content>
	</Card.Root>
</main>

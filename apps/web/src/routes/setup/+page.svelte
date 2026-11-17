<script lang="ts">
	import * as Alert from '#lib/components/ui/alert/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Card from '#lib/components/ui/card/index.js';
	import * as Field from '#lib/components/ui/field/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import {
		product,
		setup_copy,
		sign_in_copy,
	} from '#lib/messaging.js';
	import { setup_schema } from '#lib/setup-schemas.js';
	import { complete_setup } from '#lib/setup.remote.js';

	const setup_form = complete_setup.preflight(setup_schema);
	const { email, _password, _code } = setup_form.fields;
	const check = () => setup_form.validate({ preflightOnly: true });
</script>

<svelte:head>
	<title>{setup_copy.title} | {product.name}</title>
</svelte:head>

<main class="mx-auto max-w-md px-6 py-16">
	<Card.Root>
		<Card.Header>
			<Card.Title>
				<h1 class="text-2xl">{setup_copy.title}</h1>
			</Card.Title>
			<Card.Description>{setup_copy.description}</Card.Description>
		</Card.Header>
		<Card.Content>
			<form
				novalidate
				{...setup_form}
				oninput={check}
				onfocusout={check}
			>
				<Field.Group>
					{#each setup_form.fields.issues() ?? [] as issue, index (index)}
						<Alert.Root variant="destructive">
							<Alert.Description>{issue.message}</Alert.Description>
						</Alert.Root>
					{/each}
					<Field.Field
						data-invalid={_code.issues()?.length ? true : undefined}
					>
						<Field.Label for="setup-code">
							{setup_copy.code}
						</Field.Label>
						<Input
							id="setup-code"
							autocomplete="off"
							{..._code.as('password')}
						/>
						<Field.Description>
							{setup_copy.code_help}
						</Field.Description>
						<Field.Error errors={_code.issues()?.slice(0, 1)} />
					</Field.Field>
					<Field.Field
						data-invalid={email.issues()?.length ? true : undefined}
					>
						<Field.Label for="email">{sign_in_copy.email}</Field.Label
						>
						<Input
							id="email"
							autocomplete="email"
							{...email.as('email')}
						/>
						<Field.Error errors={email.issues()?.slice(0, 1)} />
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
							autocomplete="new-password"
							{..._password.as('password')}
						/>
						<Field.Description>
							{setup_copy.password_length}
						</Field.Description>
						<Field.Error errors={_password.issues()?.slice(0, 1)} />
					</Field.Field>
					<Button type="submit" disabled={setup_form.pending > 0}>
						{setup_form.pending > 0
							? setup_copy.submitting
							: setup_copy.submit}
					</Button>
				</Field.Group>
			</form>
		</Card.Content>
	</Card.Root>
</main>

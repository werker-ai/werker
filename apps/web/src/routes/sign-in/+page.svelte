<script lang="ts">
	import * as Alert from '#lib/components/ui/alert/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Card from '#lib/components/ui/card/index.js';
	import * as Field from '#lib/components/ui/field/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import { product, sign_in_copy } from '#lib/messaging.js';

	let { form } = $props();
</script>

<svelte:head>
	<title>{sign_in_copy.title} | {product.name}</title>
</svelte:head>

<main class="mx-auto max-w-sm px-6 py-16">
	<Card.Root>
		<Card.Header>
			<Card.Title>
				<h1 class="text-2xl">{sign_in_copy.title}</h1>
			</Card.Title>
		</Card.Header>
		<Card.Content>
			<form method="POST">
				<Field.Group>
					<Field.Field>
						<Field.Label for="email">{sign_in_copy.email}</Field.Label
						>
						<Input
							id="email"
							type="email"
							name="email"
							autocomplete="email"
							required
							value={form?.email ?? ''}
						/>
					</Field.Field>
					<Field.Field>
						<Field.Label for="password">
							{sign_in_copy.password}
						</Field.Label>
						<Input
							id="password"
							type="password"
							name="password"
							autocomplete="current-password"
							required
						/>
					</Field.Field>
					{#if form?.failed}
						<Alert.Root variant="destructive">
							<Alert.Description>
								{sign_in_copy.failed}
							</Alert.Description>
						</Alert.Root>
					{/if}
					<Button type="submit">{sign_in_copy.submit}</Button>
				</Field.Group>
			</form>
		</Card.Content>
	</Card.Root>
</main>

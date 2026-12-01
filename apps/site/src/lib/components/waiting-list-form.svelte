<script lang="ts">
	import { waiting_list_copy as copy } from '#lib/messaging.ts';
	import { join } from '#lib/waiting-list.remote.ts';
	import { interests, type Interest } from '#lib/waiting-list.ts';
	import { email_address_length } from '@werkerai/rules';
	import { Button } from '@werkerai/ui/button';
	import * as Field from '@werkerai/ui/field';
	import { Input } from '@werkerai/ui/input';
	import * as RadioGroup from '@werkerai/ui/radio-group';

	const { email, interest, website } = join.fields;

	let picked = $state<Interest>('use');

	const issue = $derived(email.issues()?.[0]?.message);

	const problem = $derived(
		issue ??
			(join.result && join.result !== 'joined'
				? copy.results[join.result]
				: undefined),
	);
</script>

<form {...join} class="grid max-w-xl gap-5">
	<input {...interest.as('hidden', picked)} />
	<Field.Set>
		<Field.Legend variant="label">{copy.interest}</Field.Legend>
		<RadioGroup.Root
			bind:value={picked}
			class="flex flex-wrap gap-x-6 gap-y-2"
		>
			{#each interests as name (name)}
				<Field.Field orientation="horizontal" class="w-auto">
					<RadioGroup.Item value={name} id="interest-{name}" />
					<Field.Label for="interest-{name}" class="font-normal">
						{copy.interests[name]}
					</Field.Label>
				</Field.Field>
			{/each}
		</RadioGroup.Root>
	</Field.Set>
	<Field.Field>
		<Field.Label for="waiting-email">{copy.label}</Field.Label>
		<div class="flex flex-wrap gap-3">
			<Input
				id="waiting-email"
				autocomplete="email"
				required
				maxlength={email_address_length}
				placeholder={copy.placeholder}
				class="min-w-56 flex-1"
				aria-describedby="waiting-answer"
				{...email.as('email')}
			/>
			<Button type="submit" disabled={join.pending > 0}>
				{join.pending > 0 ? copy.joining : copy.join}
			</Button>
		</div>
		<!-- For programs that fill in every field; people never reach it. -->
		<div class="sr-only" aria-hidden="true">
			<input
				tabindex="-1"
				autocomplete="off"
				{...website.as('text')}
			/>
		</div>
	</Field.Field>
	<!-- As tall as its longest answer, so the page does not jump. -->
	<p
		id="waiting-answer"
		role="status"
		class={[
			'min-h-10 text-sm',
			problem && 'text-destructive',
			!problem && join.result && 'font-medium',
			!problem && !join.result && 'text-muted-foreground',
		]}
	>
		{problem ?? (join.result ? copy.results.joined : copy.privacy)}
	</p>
</form>

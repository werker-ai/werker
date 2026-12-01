<!-- A factory with no starter, offered on /factories/teams while the workspace has none: its members as the factory chat marks them, how many requests it has finished, and Save as starter. -->
<script lang="ts">
	import MemberMark from '#lib/components/factory/member-mark.svelte';
	import Hint from '#lib/components/hint.svelte';
	import { starter_marks } from '#lib/factory/starter.js';
	import { starters_copy as copy } from '#lib/messaging.js';
	import type { StarterCandidate } from '@werkerai/domain';
	import { Button } from '@werkerai/ui/button';
	import * as Card from '@werkerai/ui/card';

	let {
		factory,
		editable,
		save,
	}: {
		factory: StarterCandidate;
		editable: boolean;
		save: (factory_id: string) => Promise<void>;
	} = $props();

	const marks = $derived(starter_marks(factory.members));

	let saving = $state(false);

	async function save_it() {
		saving = true;

		try {
			await save(factory.id);
		} finally {
			saving = false;
		}
	}
</script>

<Card.Root class="h-full gap-3 py-4">
	<Card.Header class="gap-1.5 px-4">
		<Card.Title class="min-w-0 truncate">
			<a
				href={`/factories/${encodeURIComponent(factory.id)}`}
				class="hover:underline"
			>
				{factory.name}
			</a>
		</Card.Title>
		{#if factory.description}
			<Card.Description>
				<Hint text={factory.description} class="line-clamp-1">
					{factory.description}
				</Hint>
			</Card.Description>
		{/if}
	</Card.Header>
	<Card.Content class="grid gap-3 px-4">
		<ul
			class="flex flex-wrap gap-x-3 gap-y-1.5 text-xs"
			aria-label={copy.members}
		>
			{#each factory.members as member, index (index)}
				<li class="flex min-w-0 items-center gap-1.5">
					<MemberMark member={marks[index]} size="sm" />
					<span class="max-w-40 truncate">{member.name}</span>
				</li>
			{/each}
		</ul>
		<div class="flex flex-wrap items-center justify-between gap-2">
			<p class="text-xs text-muted-foreground">
				{copy.handled(factory.finished)}
			</p>
			{#if editable}
				<Button
					size="sm"
					variant="outline"
					disabled={saving}
					onclick={save_it}
				>
					{saving ? copy.saving : copy.save_as_starter}
				</Button>
			{/if}
		</div>
	</Card.Content>
</Card.Root>

<!-- One starter on /factories/teams: its members as the factory chat marks them, what it is for, how its factories have done, and whether any changed since. Opens the starter's page. -->
<script lang="ts">
	import MemberMark from '#lib/components/factory/member-mark.svelte';
	import Hint from '#lib/components/hint.svelte';
	import { starter_marks } from '#lib/factory/starter.js';
	import { starters_copy as copy } from '#lib/messaging.js';
	import GitCompareArrowsIcon from '@lucide/svelte/icons/git-compare-arrows';
	import type { StarterOverview } from '@werkerai/domain';
	import * as Card from '@werkerai/ui/card';
	import Outcomes from './outcomes.svelte';

	let { starter }: { starter: StarterOverview } = $props();

	const marks = $derived(starter_marks(starter.members));
</script>

<Card.Root
	class="relative h-full gap-4 py-4 transition-colors focus-within:ring-[3px] focus-within:ring-ring/50 hover:border-ring/60"
>
	<Card.Header class="gap-2 px-4">
		<Card.Title class="min-w-0">
			<!-- The whole card is the link; the title names it. -->
			<Hint text={starter.description}>
				{#snippet child(props)}
					<a
						{...props}
						href={`/factories/teams/${encodeURIComponent(starter.id)}`}
						class="truncate outline-none after:absolute after:inset-0 after:rounded-xl"
						aria-label={copy.open(starter.name)}
					>
						{starter.name}
					</a>
				{/snippet}
			</Hint>
		</Card.Title>
		{#if starter.description}
			<Card.Description class="line-clamp-1">
				{starter.description}
			</Card.Description>
		{/if}
	</Card.Header>
	<Card.Content class="grid gap-3 px-4">
		<ul
			class="flex flex-wrap gap-x-3 gap-y-1.5 text-xs"
			aria-label={copy.members}
		>
			{#each starter.members as member, index (index)}
				<li class="flex min-w-0 items-center gap-1.5">
					<MemberMark member={marks[index]} size="sm" />
					<span class="max-w-40 truncate">{member.name}</span>
				</li>
			{/each}
		</ul>
		<Outcomes outcomes={starter.outcomes} />
		{#if starter.drift.length > 0}
			<p class="flex items-center gap-1.5 text-xs text-warning">
				<GitCompareArrowsIcon
					class="size-3.5 shrink-0"
					aria-hidden="true"
				/>
				{copy.drift(starter.drift.length)}
			</p>
		{/if}
	</Card.Content>
</Card.Root>

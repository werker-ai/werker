<!-- What a factory works on and who is in it, to read; the team is edited on its own page. -->
<script lang="ts">
	import FactoryBrief from '#lib/components/factory/factory-brief.svelte';
	import FactoryWorkflows from '#lib/components/factory/factory-workflows.svelte';
	import type { get_factory } from '#lib/remote/factories.remote.js';
	import { item_copy } from '#lib/messaging.js';
	import UsersIcon from '@lucide/svelte/icons/users';
	import { Badge } from '@werkerai/ui/badge';
	import { Button } from '@werkerai/ui/button';
	import * as Card from '@werkerai/ui/card';

	let {
		factory,
		more,
		can_edit,
	}: {
		factory: Awaited<ReturnType<typeof get_factory>>;
		/** The description, when one line cannot hold it. */
		more: string;
		can_edit: boolean;
	} = $props();

	const members = $derived(
		[...factory.members].sort(
			(a, b) => Number(b.role === 'lead') - Number(a.role === 'lead'),
		),
	);
</script>

<div class="grid min-w-0 gap-6">
	<FactoryBrief brief={factory.brief} {more} open />
	<FactoryWorkflows factory_id={factory.id} {can_edit} />
	<Card.Root>
		<Card.Header>
			<Card.Title>{item_copy.team}</Card.Title>
			<Card.Action>
				<Button
					variant="outline"
					size="sm"
					href={`/factories/${factory.id}/team`}
				>
					<UsersIcon />{item_copy.edit_team}
				</Button>
			</Card.Action>
		</Card.Header>
		<Card.Content>
			<ul class="divide-y rounded-lg border">
				{#each members as member (member.agent_id)}
					<li class="grid gap-1 px-4 py-3 text-sm">
						<span class="flex items-center gap-2 font-medium">
							{member.name}
							{#if member.role === 'lead'}
								<Badge variant="secondary">{item_copy.lead}</Badge>
							{/if}
						</span>
						<span class="line-clamp-2 text-muted-foreground">
							{member.responsibilities}
						</span>
					</li>
				{/each}
			</ul>
		</Card.Content>
	</Card.Root>
</div>

<script lang="ts">
	import PageHeader from '#lib/components/page-header.svelte';
	import StarterCandidate from '#lib/components/starter/candidate.svelte';
	import StarterCard from '#lib/components/starter/card.svelte';
	import NewTeam from '#lib/components/starter/new-team.svelte';
	import Presets from '#lib/components/starter/presets.svelte';
	import {
		get_starter_candidates,
		get_starter_overviews,
		save_factory_as_starter,
	} from '#lib/factory-starters.remote.js';
	import { starters_copy as copy, product } from '#lib/messaging.js';
	import { trace_enter } from '#lib/motion.js';
	import { page } from '$app/state';
	import UsersIcon from '@lucide/svelte/icons/users';
	import * as Empty from '@werkerai/ui/empty';
	import { toast } from 'svelte-sonner';

	const [starters, candidates] = $derived(
		await Promise.all([
			get_starter_overviews(),
			get_starter_candidates(),
		]),
	);

	// Once a factory is saved here, the others stay offered for this
	// visit, so the cards do not vanish under the person.
	let saved_here = $state(false);

	const offering = $derived(
		(starters.length === 0 || saved_here) && candidates.length > 0,
	);

	async function save(factory_id: string) {
		try {
			const starter = await save_factory_as_starter(factory_id);

			saved_here = true;
			toast.success(copy.saved(starter.name));
		} catch (error) {
			toast.error(
				error instanceof Error ? error.message : String(error),
			);
		}
	}
</script>

<svelte:head>
	<title>{copy.title} | {product.name}</title>
</svelte:head>

<div class="flex w-full min-w-0 flex-col gap-6 p-4 md:p-6">
	<PageHeader title={copy.title} description={copy.description}>
		{#snippet actions()}
			{#if page.data.edit_permissions.agent}
				<NewTeam />
			{/if}
		{/snippet}
	</PageHeader>

	{#if starters.length === 0 && !offering}
		<Empty.Root class="border">
			<Empty.Header>
				<Empty.Media variant="icon"><UsersIcon /></Empty.Media>
				<Empty.Title>{copy.empty_title}</Empty.Title>
				<Empty.Description>{copy.no_factories}</Empty.Description>
			</Empty.Header>
		</Empty.Root>
	{:else}
		<section class="grid gap-3">
			{#if offering}
				<p class="max-w-prose text-sm text-muted-foreground">
					{copy.candidates}
				</p>
			{/if}
			<ul
				class="grid items-stretch gap-4 sm:grid-cols-2 xl:grid-cols-3"
				aria-label={copy.list_label}
			>
				{#each starters as starter (starter.id)}
					<li class="min-w-0" in:trace_enter>
						<StarterCard {starter} />
					</li>
				{/each}
				{#if offering}
					{#each candidates as factory (factory.id)}
						<li class="min-w-0" in:trace_enter>
							<StarterCandidate
								{factory}
								editable={page.data.edit_permissions.agent}
								{save}
							/>
						</li>
					{/each}
				{/if}
			</ul>
		</section>
	{/if}

	<Presets editable={page.data.edit_permissions.agent} />
</div>

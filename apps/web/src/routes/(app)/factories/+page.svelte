<script lang="ts">
	import CreateFactoryPanel from '#lib/components/factory/create_factory_panel.svelte';
	import PageHeader from '#lib/components/page-header.svelte';
	import * as Card from '#lib/components/ui/card/index.js';
	import { get_factories } from '#lib/factories.remote.js';
	import { factories_copy, product } from '#lib/messaging.js';

	const data = $derived(await get_factories());
</script>

<svelte:head
	><title>{factories_copy.title} | {product.name}</title></svelte:head
>
<div class="mx-auto flex w-full max-w-3xl flex-col gap-6 p-4 md:p-6">
	<PageHeader
		title={factories_copy.title}
		description={factories_copy.description_text}
	/>
	<section
		aria-label={factories_copy.title}
		class="flex flex-col gap-3"
	>
		{#each data.factories as factory (factory.id)}
			<Card.Root>
				<Card.Content>
					<a
						class="font-medium underline"
						href={`/factories/${factory.id}`}
						>{factory.name}
					</a>
					<p class="text-sm text-muted-foreground">
						{factory.description}
					</p>
				</Card.Content>
			</Card.Root>
		{:else}
			<p class="text-muted-foreground">{factories_copy.empty}</p>
		{/each}
	</section>
	{#if data.can_create}
		<section class="flex flex-col gap-4">
			<h2 class="text-xl font-semibold">
				{factories_copy.new_factory}
			</h2>
			<CreateFactoryPanel />
		</section>
	{/if}
</div>

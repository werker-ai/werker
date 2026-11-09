<script lang="ts">
	import RunStatusBadge from '#lib/components/run-status-badge.svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Card from '#lib/components/ui/card/index.js';
	import * as Empty from '#lib/components/ui/empty/index.js';
	import { product, runs_copy } from '#lib/messaging.js';

	let { data } = $props();
</script>

<svelte:head>
	<title>{runs_copy.title} | {product.name}</title>
</svelte:head>

<main class="mx-auto max-w-3xl px-6 py-12">
	<h1 class="text-3xl font-semibold tracking-tight">
		{runs_copy.title}
	</h1>
	<div
		class="mt-2 flex items-center justify-between gap-4 text-sm text-muted-foreground"
	>
		<p>{runs_copy.signed_in_as} {data.email} · {data.tenant_name}</p>
		<form method="POST" action="/sign-out">
			<Button type="submit" variant="outline" size="sm">
				{runs_copy.sign_out}
			</Button>
		</form>
	</div>

	{#if data.runs.length === 0}
		<Empty.Root class="mt-8 border border-dashed">
			<Empty.Header>
				<Empty.Description>{runs_copy.empty}</Empty.Description>
			</Empty.Header>
		</Empty.Root>
	{:else}
		<ul class="mt-8 flex flex-col gap-3">
			{#each data.runs as run (run.id)}
				<li>
					<a
						class="block rounded-xl focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
						href="/runs/{run.id}"
					>
						<Card.Root class="transition-colors hover:bg-accent/50">
							<Card.Header>
								<Card.Title>
									{run.is_workflow
										? runs_copy.workflow
										: runs_copy.agent}
								</Card.Title>
								<Card.Description class="line-clamp-2">
									{run.instructions}
								</Card.Description>
								<Card.Action>
									<RunStatusBadge status={run.status} />
								</Card.Action>
							</Card.Header>
						</Card.Root>
					</a>
				</li>
			{/each}
		</ul>
	{/if}
</main>

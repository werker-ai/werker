<script lang="ts">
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
		class="mt-2 flex items-center justify-between gap-4 text-sm text-[#486257]"
	>
		<p>{runs_copy.signed_in_as} {data.email} · {data.tenant_name}</p>
		<form method="POST" action="/sign-out">
			<button class="text-[#266b50] hover:underline">
				{runs_copy.sign_out}
			</button>
		</form>
	</div>

	{#if data.runs.length === 0}
		<p class="mt-8 text-[#486257]">{runs_copy.empty}</p>
	{:else}
		<ul class="mt-8 flex flex-col gap-3">
			{#each data.runs as run (run.id)}
				<li>
					<a
						class="block rounded-xl border border-[#d6e0d8] bg-white p-4 hover:border-[#266b50]"
						href="/runs/{run.id}"
					>
						<div
							class="flex items-center justify-between gap-4 text-sm"
						>
							<span class="font-medium">
								{run.is_workflow
									? runs_copy.workflow
									: runs_copy.agent}
							</span>
							<span
								class="rounded-full bg-[#e8efe9] px-2 py-0.5 text-xs font-medium"
							>
								{run.status}
							</span>
						</div>
						<p class="mt-2 line-clamp-2 text-sm text-[#486257]">
							{run.instructions}
						</p>
					</a>
				</li>
			{/each}
		</ul>
	{/if}
</main>

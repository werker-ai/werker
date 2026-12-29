<!-- The factories made from a starter whose team has changed since: each one's diff from the starter, and copying it into the starter once read. -->
<script lang="ts">
	import type { MemberMark } from '#lib/factory/marks.js';
	import { starters_copy as copy } from '#lib/messaging.js';
	import { slide_open } from '#lib/motion.js';
	import ChevronDownIcon from '@lucide/svelte/icons/chevron-down';
	import type { StarterDrift } from '@werkerai/domain';
	import { Button } from '@werkerai/ui/button';
	import * as Collapsible from '@werkerai/ui/collapsible';
	import Changes from './changes.svelte';

	let {
		drift,
		marks,
		teams = [],
		editable,
		copy_in,
	}: {
		drift: readonly StarterDrift[];
		marks: readonly MemberMark[];
		/** The starter's teams, for each team's colour. */
		teams?: readonly { name: string }[];
		editable: boolean;
		/** Copies the factory's team into the starter. */
		copy_in: (factory: StarterDrift) => Promise<void>;
	} = $props();

	let opened = $state<string[]>([]);
	let pending = $state<string | null>(null);
	let failure = $state<{ factory_id: string; message: string }>();

	async function copy_factory(factory: StarterDrift) {
		pending = factory.factory_id;
		failure = undefined;

		try {
			await copy_in(factory);
		} catch (error) {
			failure = {
				factory_id: factory.factory_id,
				message:
					error instanceof Error ? error.message : String(error),
			};
		} finally {
			pending = null;
		}
	}
</script>

<section class="grid gap-2" aria-label={copy.drift_title}>
	<h2 class="text-sm font-medium">{copy.drift_title}</h2>
	{#if drift.length === 0}
		<p class="text-sm text-muted-foreground">{copy.drift_empty}</p>
	{:else}
		<ul class="divide-y rounded-xl border bg-card">
			{#each drift as factory (factory.factory_id)}
				{const open = $derived(opened.includes(factory.factory_id))}
				<li class="text-sm">
					<Collapsible.Root
						bind:open={
							() => open,
							(value) =>
								(opened = value
									? [...opened, factory.factory_id]
									: opened.filter((id) => id !== factory.factory_id))
						}
					>
						<div class="flex flex-wrap items-center gap-2 p-4">
							<div class="grid min-w-0 flex-1 gap-0.5">
								<a
									href={`/factories/${encodeURIComponent(factory.factory_id)}`}
									class="truncate font-medium underline-offset-4 hover:underline"
								>
									{factory.factory_name}
								</a>
								<span class="text-xs text-muted-foreground">
									{copy.drift_changes(factory.changes.length)}
								</span>
							</div>
							<Collapsible.Trigger>
								{#snippet child({ props })}
									<Button {...props} variant="ghost" size="sm">
										<ChevronDownIcon
											class={[
												'transition-transform motion-reduce:transition-none',
												open && 'rotate-180',
											]}
										/>
										{open ? copy.hide_changes : copy.show_changes}
									</Button>
								{/snippet}
							</Collapsible.Trigger>
						</div>
						<Collapsible.Content forceMount>
							{#snippet child({ props, open: shown })}
								{#if shown}
									<div
										{...props}
										class="grid gap-4 border-t p-4"
										transition:slide_open
									>
										<Changes
											changes={factory.changes}
											{marks}
											{teams}
										/>
										{#if editable}
											<div class="grid gap-2">
												<p class="text-xs text-muted-foreground">
													{copy.copy_in_hint(factory.factory_name)}
												</p>
												<div>
													<Button
														type="button"
														size="sm"
														disabled={pending !== null}
														onclick={() => copy_factory(factory)}
													>
														{copy.copy_in}
													</Button>
												</div>
											</div>
										{/if}
										{#if failure?.factory_id === factory.factory_id}
											<p role="alert" class="text-destructive">
												{failure.message}
											</p>
										{/if}
									</div>
								{/if}
							{/snippet}
						</Collapsible.Content>
					</Collapsible.Root>
				</li>
			{/each}
		</ul>
	{/if}
</section>

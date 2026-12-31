<script lang="ts">
	import { creation_copy } from '#lib/messaging.js';
	import type { RunPermissions } from '#lib/run/actions.js';
	import {
		decline_offers,
		run_offer,
	} from '#lib/remote/runs.remote.js';
	import { goto } from '$app/navigation';
	import type { RunOutcome } from '@werkerai/domain';
	import * as Alert from '@werkerai/ui/alert';
	import { Badge } from '@werkerai/ui/badge';
	import { Button } from '@werkerai/ui/button';
	import * as Card from '@werkerai/ui/card';

	type Props = {
		run: { id: string };
		/** The creation, waiting at the saved work it offers. */
		current: Pick<RunOutcome, 'offers' | 'resumes'>;
		/** Running saved work and continuing creation need run_workflow. */
		permissions: Pick<RunPermissions, 'run_workflow'>;
		/** Called once creation is queued again to make something new. */
		answered: () => void;
	};

	let { run, current, permissions, answered }: Props = $props();

	const run_id = $derived(run.id);
	const offers = $derived(current.offers ?? []);
	const resumes = $derived(current.resumes ?? 0);
	const can_run = $derived(permissions.run_workflow);

	let pending = $state(false);
	let failure = $state('');

	async function act(work: () => Promise<void>) {
		pending = true;
		failure = '';

		try {
			await work();
		} catch (error) {
			failure =
				error instanceof Error ? error.message : String(error);
		} finally {
			pending = false;
		}
	}
</script>

<Card.Root class="gap-4 py-5">
	<Card.Header class="px-5">
		<Card.Description>
			{creation_copy.offers_description}
		</Card.Description>
	</Card.Header>
	<Card.Content class="grid gap-3 px-5">
		{#each offers as offer (offer.id)}
			<div
				class="flex flex-wrap items-start justify-between gap-3 rounded-lg border p-3"
			>
				<div class="grid min-w-0 flex-1 gap-1">
					<span class="flex items-center gap-2 text-sm font-medium">
						{offer.name}
						<Badge variant="secondary">
							{creation_copy.offer_kind[offer.kind]}
						</Badge>
					</span>
					<span class="line-clamp-2 text-xs text-muted-foreground">
						{offer.does}
					</span>
				</div>
				{#if can_run}
					<Button
						size="sm"
						disabled={pending}
						onclick={() =>
							act(async () => {
								const queued = await run_offer({
									run_id,
									offer_id: offer.id,
								});

								await goto(`/runs/${queued}`);
							})
						}
					>
						{creation_copy.offer_run}
					</Button>
				{/if}
			</div>
		{/each}
		{#if failure}
			<Alert.Root variant="destructive">
				<Alert.Description>{failure}</Alert.Description>
			</Alert.Root>
		{/if}
	</Card.Content>
	{#if can_run}
		<Card.Footer class="px-5">
			<Button
				variant="outline"
				disabled={pending}
				onclick={() =>
					act(async () => {
						await decline_offers({ run_id, resumes });
						answered();
					})
				}
			>
				{creation_copy.offer_new}
			</Button>
		</Card.Footer>
	{/if}
</Card.Root>

<!-- The procedure an agent worked out on a run, and discarding it. -->
<script lang="ts">
	import Hint from '#lib/components/hint.svelte';
	import LongText from '#lib/components/item/long-text.svelte';
	import { equipment_copy } from '#lib/messaging.js';
	import { date_and_time } from '#lib/observability/format.js';
	import { discard_equipment } from '#lib/remote/workflows.remote.js';
	import type { AgentEquipment } from '@werkerai/domain';
	import * as Alert from '@werkerai/ui/alert';
	import { Button } from '@werkerai/ui/button';
	import * as Card from '@werkerai/ui/card';

	let {
		agent_id,
		equipment,
		can_edit,
	}: {
		agent_id: string;
		equipment: AgentEquipment | null;
		can_edit: boolean;
	} = $props();

	let discarding = $state(false);
	let discard_failure = $state('');

	async function discard() {
		discarding = true;
		discard_failure = '';

		try {
			await discard_equipment(agent_id);
		} catch (error) {
			discard_failure =
				error instanceof Error ? error.message : String(error);
		} finally {
			discarding = false;
		}
	}
</script>

<Card.Root>
	<Card.Header>
		<Card.Title>{equipment_copy.title}</Card.Title>
		<Card.Description>{equipment_copy.description}</Card.Description>
		{#if equipment && can_edit}
			<Card.Action>
				<Hint text={equipment_copy.discard_note}>
					{#snippet child(props)}
						<Button
							{...props}
							variant="outline"
							size="sm"
							disabled={discarding}
							onclick={(event) => {
								props.onclick?.(event);
								void discard();
							}}
						>
							{discarding
								? equipment_copy.discarding
								: equipment_copy.discard}
						</Button>
					{/snippet}
				</Hint>
			</Card.Action>
		{/if}
	</Card.Header>
	<Card.Content class="grid gap-3">
		{#if discard_failure}
			<Alert.Root variant="destructive">
				<Alert.Description>{discard_failure}</Alert.Description>
			</Alert.Root>
		{/if}
		{#if equipment}
			<LongText text={equipment.procedure} />
			<p class="text-xs text-muted-foreground">
				{equipment_copy.from_run}
				{date_and_time(equipment.created_at)}
				{#if equipment.source_run_id}
					,
					<a
						class="underline-offset-4 hover:underline"
						href="/runs/{equipment.source_run_id}"
					>
						{equipment_copy.source_run}
					</a>
				{/if}
			</p>
		{:else}
			<p class="text-sm text-muted-foreground">
				{equipment_copy.empty}
			</p>
		{/if}
	</Card.Content>
</Card.Root>

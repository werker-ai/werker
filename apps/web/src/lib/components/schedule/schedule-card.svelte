<script lang="ts">
	import * as Card from '#lib/components/ui/card/index.js';
	import { schedule_copy } from '#lib/messaging.js';
	import { get_schedule } from '#lib/workflows.remote.js';
	import type { RunModel } from '@werkerai/domain';
	import ScheduleForm from './schedule-form.svelte';

	type Props = {
		/** The saved workflow or agent the schedule runs. */
		target: { workflow_id: string } | { agent_id: string };
		/** Chat models the tenant's connections offer. */
		models: readonly RunModel[];
		/** Whether the member may change the schedule. */
		can_edit: boolean;
	};

	let { target, models, can_edit }: Props = $props();

	const schedule = $derived(await get_schedule(target));
</script>

<Card.Root>
	<Card.Header>
		<Card.Title>{schedule_copy.title}</Card.Title>
		<Card.Description>{schedule_copy.description}</Card.Description>
	</Card.Header>
	<Card.Content>
		<!-- Keyed so the fields start from the saved schedule again when
		     it is saved, removed, or another item opens. -->
		{#key `${JSON.stringify(target)}:${JSON.stringify(schedule)}`}
			<ScheduleForm {target} {schedule} {models} {can_edit} />
		{/key}
	</Card.Content>
</Card.Root>

<!-- A room's team as a badge: its colour and name, or the leads' room. -->
<script lang="ts">
	import { room_tone } from '#lib/factory/marks.js';
	import { team_rooms_copy } from '#lib/messaging.js';
	import { Badge } from '@werkerai/ui/badge';

	let {
		teams,
		team_id,
		class: classes = '',
	}: {
		teams: readonly { id: string; name: string }[];
		/** The room's team; null for the leads' room. */
		team_id: string | null;
		class?: string;
	} = $props();

	const name = $derived(
		teams.find((team) => team.id === team_id)?.name ??
			team_rooms_copy.leads_room,
	);
</script>

<Badge
	variant="secondary"
	class={['shrink-0 gap-1.5', classes]}
	data-testid="room-team"
>
	<span
		aria-hidden="true"
		class={['size-1.5 rounded-xs', room_tone(teams, team_id).mark]}
	></span>
	{name}
</Badge>

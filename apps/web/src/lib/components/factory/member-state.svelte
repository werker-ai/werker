<!-- What one member is doing now, as a dot and a short line (lib/factory/status.ts). -->
<script lang="ts">
	import { clock } from '#lib/clock.svelte.js';
	import { format_duration, parse_time } from '#lib/duration.js';
	import type { MemberMark } from '#lib/factory/marks.js';
	import type { MemberState } from '#lib/factory/status.js';
	import { member_state_copy as copy } from '#lib/messaging.js';

	let {
		state,
		marks,
	}: {
		state: MemberState;
		/** Every member's mark, for the names it waits for or answers. */
		marks: ReadonlyMap<string, MemberMark>;
	} = $props();

	const name_of = (agent_id: string) =>
		marks.get(agent_id)?.mark ?? agent_id.slice(0, 2);

	const elapsed = $derived(
		state.kind === 'working'
			? format_duration(clock.now - parse_time(state.started_at))
			: '',
	);

	const line = $derived.by(() => {
		if (state.kind === 'needs_input') return copy.needs_input;

		if (state.kind === 'idle') return copy.idle;

		if (state.kind === 'waiting')
			return state.waiting_on.length
				? copy.waiting_for(state.waiting_on.map(name_of).join(', '))
				: copy.queued;

		const time = state.reading
			? copy.reading_for(elapsed)
			: copy.working_for(elapsed);

		const about = state.answering
			? copy.answering(name_of(state.answering), state.about)
			: state.about;

		return `${time} · ${about}`;
	});
</script>

<span
	class="flex min-w-0 items-center gap-1.5"
	data-state={state.kind}
>
	<span
		aria-hidden="true"
		class={[
			'size-2 shrink-0 rounded-full',
			state.kind === 'working' &&
				'animate-pulse bg-info motion-reduce:animate-none',
			state.kind === 'needs_input' && 'bg-warning',
			state.kind === 'waiting' && 'bg-warning/60',
			state.kind === 'idle' && 'bg-muted-foreground/50',
		]}
	></span>
	<span class="min-w-0 truncate" title={line}>{line}</span>
</span>

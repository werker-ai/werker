<!-- One member of a team or a role preset, as the factory chat marks it: its mark and colour, name, role, one line of responsibilities, and its model and tools as chips. Actions go in the corner. -->
<script lang="ts">
	import MemberMark from '#lib/components/factory/member-mark.svelte';
	import Hint from '#lib/components/hint.svelte';
	import type { MemberMark as Mark } from '#lib/factory/marks.js';
	import { teams_copy as copy } from '#lib/messaging.js';
	import type { RunModel } from '@werkerai/domain';
	import { Badge } from '@werkerai/ui/badge';
	import type { Snippet } from 'svelte';

	let {
		member,
		mark,
		models,
		badge,
		role_label,
		handle,
		actions,
	}: {
		member: {
			role: 'lead' | 'team_lead' | 'member';
			name: string;
			responsibilities: string;
			model_id: string;
			allowed_tools: readonly string[];
		};
		mark: Mark | undefined;
		models: readonly RunModel[];
		/** Beside the role, such as Built-in or Edited for a preset. */
		badge?: string;
		/** Instead of Lead or Specialist, such as Head on a team board. */
		role_label?: string;
		/** Before the mark: a team board's drag handle. */
		handle?: Snippet;
		actions?: Snippet;
	} = $props();

	const model = $derived(
		models.find((item) => item.id === member.model_id)?.label ??
			member.model_id,
	);
</script>

<article
	class={[
		'grid min-w-0 gap-2 rounded-xl border bg-card p-3 text-sm',
		mark?.tone.bubble,
	]}
>
	<div class="flex min-w-0 items-center gap-2">
		{@render handle?.()}
		<MemberMark member={mark} />
		<h3 class="min-w-12 truncate font-medium">{member.name}</h3>
		<!-- An empty label leaves the role to where the card is: a team column. -->
		{#if role_label !== ''}
			<Badge variant="secondary" class="shrink-0">
				{role_label ??
					(member.role === 'member' ? copy.member : copy.lead)}
			</Badge>
		{/if}
		{#if badge}
			<Badge variant="outline" class="shrink-0">{badge}</Badge>
		{/if}
		{#if actions}
			<div class="ms-auto flex shrink-0 items-center gap-1">
				{@render actions()}
			</div>
		{/if}
	</div>
	<p class="text-muted-foreground">
		<Hint
			text={member.responsibilities}
			class="line-clamp-1 wrap-anywhere"
		>
			{member.responsibilities}
		</Hint>
	</p>
	<ul class="flex flex-wrap gap-1.5 text-xs" aria-label={copy.tools}>
		{#if model}
			<li>
				<Badge
					variant="outline"
					class="max-w-56 truncate font-normal"
				>
					{model}
				</Badge>
			</li>
		{/if}
		{#each member.allowed_tools as tool (tool)}
			<li>
				<Badge variant="outline" class="font-normal">{tool}</Badge>
			</li>
		{:else}
			<li class="text-muted-foreground">{copy.no_tools}</li>
		{/each}
	</ul>
</article>

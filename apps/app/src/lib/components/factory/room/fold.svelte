<!-- Messages members sent each other, folded into one line; opened, one compact line each ("TL → SD: text"). -->
<script lang="ts">
	import Hint from '#lib/components/hint.svelte';
	import { format_duration, parse_time } from '#lib/duration.js';
	import type { MemberMark } from '#lib/factory/marks.js';
	import type { RoomMessage } from '#lib/factory/room-view.js';
	import { factory_threads_copy, room_copy } from '#lib/messaging.js';
	import { slide_open } from '#lib/motion.js';
	import ArrowRightIcon from '@lucide/svelte/icons/arrow-right';
	import ChevronRightIcon from '@lucide/svelte/icons/chevron-right';
	import * as Collapsible from '@werkerai/ui/collapsible';
	import MemberMarkView from '../member-mark.svelte';

	let {
		messages,
		started_at,
		ended_at,
		authors,
	}: {
		messages: readonly RoomMessage[];
		started_at: string;
		ended_at: string;
		/** The members who wrote in it, by mark. */
		authors: readonly (MemberMark | undefined)[];
	} = $props();

	let open = $state(false);

	const worked = $derived(
		format_duration(parse_time(ended_at) - parse_time(started_at)),
	);
</script>

<Collapsible.Root
	bind:open
	class="rounded-xl border border-dashed sm:ms-8"
>
	<Collapsible.Trigger
		class="flex w-full flex-wrap items-center gap-2 rounded-xl px-3 py-2 text-start text-sm text-muted-foreground hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
	>
		<ChevronRightIcon
			class={[
				'size-4 shrink-0 transition-transform motion-reduce:transition-none',
				open && 'rotate-90',
			]}
		/>
		<span>{room_copy.worked_for(worked, messages.length)}</span>
		<span class="inline-flex gap-0.5">
			{#each authors as member, index (member?.agent_id ?? index)}
				<MemberMarkView {member} size="sm" />
			{/each}
		</span>
	</Collapsible.Trigger>
	<Collapsible.Content forceMount>
		{#snippet child({ props, open: shown })}
			{#if shown}
				<div {...props} transition:slide_open>
					<ul
						aria-label={room_copy.between}
						class="grid gap-2 px-3 pt-1 pb-3 text-sm"
					>
						{#each messages as message (message.id)}
							<li
								class="grid grid-cols-[auto_minmax(0,1fr)] items-baseline gap-2"
							>
								<span class="text-xs whitespace-nowrap">
									<b class={message.member?.tone.text}>
										{message.member?.mark ?? '?'}
									</b>
									<ArrowRightIcon
										aria-hidden="true"
										class="inline-block size-3 align-middle"
									/>
									<span class="sr-only">
										{factory_threads_copy.to}
									</span>
									{#each message.to_marks as to, index (index)}
										{#if index},{/if}
										<b class={to?.tone.text}>{to?.mark ?? '?'}</b>
									{:else}
										<b>{room_copy.everyone}</b>
									{/each}
								</span>
								{#if message.run_id}
									<Hint text={message.content}>
										{#snippet child(props)}
											<a
												{...props}
												href={`/runs/${message.run_id}`}
												class="line-clamp-3 min-w-0 wrap-anywhere text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
											>
												{message.content}
											</a>
										{/snippet}
									</Hint>
								{:else}
									<Hint
										text={message.content}
										class="line-clamp-3 min-w-0 wrap-anywhere text-muted-foreground"
									>
										{message.content}
									</Hint>
								{/if}
							</li>
						{/each}
					</ul>
				</div>
			{/if}
		{/snippet}
	</Collapsible.Content>
</Collapsible.Root>

<!-- A room's feed: the person's messages and replies to them in full, member-to-member messages folded (lib/factory/fold.ts). -->
<script lang="ts">
	import type { FeedItem } from '#lib/factory/fold.js';
	import type { MemberMark } from '#lib/factory/marks.js';
	import type { RoomMessage } from '#lib/factory/room-view.js';
	import { factory_threads_copy } from '#lib/messaging.js';
	import { line_enter } from '#lib/motion.js';
	import MessageSquareIcon from '@lucide/svelte/icons/message-square';
	import * as Empty from '@werkerai/ui/empty';
	import MessageBubble from './message-bubble.svelte';
	import RoomFold from './fold.svelte';

	let {
		feed,
		marks,
		factory_id,
	}: {
		feed: readonly FeedItem<RoomMessage>[];
		marks: ReadonlyMap<string, MemberMark>;
		factory_id: string;
	} = $props();
</script>

<section
	aria-label={factory_threads_copy.messages}
	class="flex min-w-0 flex-col gap-6"
>
	{#each
		feed as item (item.kind === 'fold'
			? `fold:${item.id}`
			: item.message.id)
	}
		<div in:line_enter class="min-w-0">
			{#if item.kind === 'message'}
				<MessageBubble message={item.message} {factory_id} />
			{:else}
				<RoomFold
					messages={item.messages}
					started_at={item.started_at}
					ended_at={item.ended_at}
					authors={item.authors.map((id) => marks.get(id))}
				/>
			{/if}
		</div>
	{:else}
		<Empty.Root class="py-12">
			<Empty.Header>
				<Empty.Media variant="icon">
					<MessageSquareIcon />
				</Empty.Media>
				<Empty.Description>
					{factory_threads_copy.empty}
				</Empty.Description>
			</Empty.Header>
		</Empty.Root>
	{/each}
</section>

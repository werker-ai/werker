<script lang="ts">
	import { Badge } from '#lib/components/ui/badge/index.js';
	import * as Empty from '#lib/components/ui/empty/index.js';
	import { factory_detail_copy } from '#lib/messaging.js';
	import ChevronRightIcon from '@lucide/svelte/icons/chevron-right';
	import MessagesSquareIcon from '@lucide/svelte/icons/messages-square';
	import type { FactoryThread } from '@werkerai/domain';

	let {
		factory_id,
		threads,
		can_start,
	}: {
		factory_id: string;
		threads: readonly FactoryThread[];
		can_start: boolean;
	} = $props();
</script>

<section
	class="grid gap-3"
	aria-label={factory_detail_copy.conversations}
>
	<h2 class="text-sm font-medium text-muted-foreground">
		{factory_detail_copy.conversations}
	</h2>
	{#if threads.length > 0}
		<ul class="divide-y rounded-xl border">
			{#each threads as thread (thread.id)}
				<li>
					<a
						class="flex min-w-0 items-center gap-3 rounded-lg px-4 py-4 transition-colors hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
						href={`/factories/${factory_id}/threads/${thread.id}`}
					>
						<MessagesSquareIcon
							class="size-4 shrink-0 text-muted-foreground"
						/>
						<span
							class="min-w-0 flex-1 text-sm font-medium wrap-break-word"
						>
							{thread.subject}
						</span>
						{#if thread.status === 'archived'}
							<Badge variant="secondary" class="shrink-0">
								{factory_detail_copy.archived}
							</Badge>
						{/if}
						<ChevronRightIcon
							class="size-4 shrink-0 text-muted-foreground"
						/>
					</a>
				</li>
			{/each}
		</ul>
	{:else}
		<Empty.Root class="border border-dashed py-10">
			<Empty.Header>
				<Empty.Media variant="icon">
					<MessagesSquareIcon />
				</Empty.Media>
				<Empty.Title>
					{factory_detail_copy.no_conversations}
				</Empty.Title>
				<Empty.Description>
					{can_start
						? factory_detail_copy.conversation_hint
						: factory_detail_copy.read_only_hint}
				</Empty.Description>
			</Empty.Header>
		</Empty.Root>
	{/if}
</section>

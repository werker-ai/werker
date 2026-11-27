<script lang="ts">
	import type { CreationView } from '#lib/creation.js';
	import { creation_copy, shaping_copy } from '#lib/messaging.js';
	import { line_enter } from '#lib/motion.js';
	import CheckIcon from '@lucide/svelte/icons/check';
	import LoaderCircleIcon from '@lucide/svelte/icons/loader-circle';
	import MessageCircleQuestionMarkIcon from '@lucide/svelte/icons/message-circle-question-mark';
	import PlugIcon from '@lucide/svelte/icons/plug';

	/** What creation has said and done so far, as its page's progress list. */
	let { view }: { view: CreationView } = $props();

	// What a line says when creation stopped for the person.
	const stopped = {
		asked: shaping_copy.asked,
		brief: shaping_copy.briefed,
		setup: creation_copy.setup_stopped,
	};
</script>

{#snippet marker(state: 'done' | 'live' | 'look' | 'ask')}
	<span
		class="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border bg-background text-muted-foreground"
	>
		{#if state === 'live'}
			<LoaderCircleIcon
				class="size-3 animate-spin motion-reduce:animate-none"
			/>
		{:else if state === 'look'}
			<PlugIcon class="size-3" />
		{:else if state === 'ask'}
			<MessageCircleQuestionMarkIcon class="size-3 text-warning" />
		{:else}
			<CheckIcon class="size-3 text-success" />
		{/if}
	</span>
{/snippet}

<ol class="grid gap-3 text-sm" aria-live="polite">
	{#if !view.started}
		{#if view.stage === 'queued'}
			<li in:line_enter class="flex items-start gap-3">
				{@render marker('live')}
				<span>{creation_copy.waiting}</span>
			</li>
		{/if}
	{:else}
		<li in:line_enter class="flex items-start gap-3">
			{@render marker('done')}
			<span>{creation_copy.read}</span>
		</li>
	{/if}

	{#each view.lines as line (line.line)}
		<li in:line_enter class="flex items-start gap-3">
			{#if line.kind === 'looking'}
				{@render marker(line.live ? 'live' : 'look')}
				<div class="grid min-w-0 gap-0.5">
					{#each line.looked as connection, index (index)}
						<span>{creation_copy.looked(connection)}</span>
					{:else}
						<span>{creation_copy.looking}</span>
					{/each}
				</div>
			{:else if line.kind === 'lookup'}
				{@render marker(line.live ? 'live' : 'look')}
				<span>
					{line.live
						? shaping_copy.looking_up(line.text)
						: shaping_copy.looked_up(line.text)}
				</span>
			{:else if line.kind === 'asked' || line.kind === 'setup' || line.kind === 'brief'}
				{@render marker('ask')}
				<div class="grid min-w-0 gap-0.5">
					<span>{stopped[line.kind]}</span>
					<!-- While it waits, the card below says what was asked. -->
					<span
						hidden={view.stage === 'asking'}
						class="text-xs whitespace-pre-wrap text-muted-foreground"
					>
						{line.text}
					</span>
				</div>
			{:else}
				{@render marker(line.live ? 'live' : 'done')}
				<p
					class={[
						'min-w-0 wrap-anywhere whitespace-pre-wrap',
						line.kind === 'thinking' && 'text-muted-foreground',
						line.kind === 'thinking' && !line.live && 'line-clamp-3',
					]}
				>
					{#if line.text}
						{line.text}
					{:else}
						{creation_copy.thinking}
					{/if}
					{#if line.live}
						<span
							class="ms-0.5 inline-block h-3.5 w-1.5 translate-y-0.5 animate-pulse rounded-sm bg-foreground/60 motion-reduce:animate-none"
							aria-hidden="true"
						></span>
					{/if}
				</p>
			{/if}
		</li>
	{/each}

	{#if view.stage === 'queued' && view.started}
		<li
			in:line_enter
			class="flex items-start gap-3 text-muted-foreground"
		>
			{@render marker('live')}
			<span>{creation_copy.waiting}</span>
		</li>
	{:else if view.stage === 'working' && !view.lines.some((line) => line.live)}
		<li
			in:line_enter
			class="flex items-start gap-3 text-muted-foreground"
		>
			{@render marker('live')}
			<span>{creation_copy.working}</span>
		</li>
	{:else if view.stage === 'saved'}
		<li in:line_enter class="flex items-start gap-3 font-medium">
			{@render marker('done')}
			<span>
				{view.factory
					? creation_copy.team_created(view.factory.name)
					: creation_copy.saved(view.saved_steps ?? 0)}
			</span>
		</li>
	{/if}
</ol>

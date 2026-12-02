<!-- A room's feed, the one part of the room that scrolls, following new content like a chat (lib/factory/follow.ts): it starts at the bottom, keeps the latest in view while the person is there, and offers "New messages ↓" when they have scrolled up. -->
<script lang="ts">
	import { near_bottom } from '#lib/factory/follow.js';
	import { room_copy } from '#lib/messaging.js';
	import { slide_open } from '#lib/motion.js';
	import ArrowDownIcon from '@lucide/svelte/icons/arrow-down';
	import { Button } from '@werkerai/ui/button';
	import { untrack, type Snippet } from 'svelte';
	import type { Attachment } from 'svelte/attachments';
	import { prefersReducedMotion } from 'svelte/motion';

	let {
		children,
		count,
	}: {
		children: Snippet;
		/**
		 * How many messages and live rows the feed holds. Content that
		 * grows without it (a fold the person opened) is not news.
		 */
		count: number;
	} = $props();

	/** New content arrived while the person was scrolled up. */
	let unseen = $state(false);
	let scroller: HTMLElement | undefined;

	// Whether the person was at the bottom before the content grew, and
	// whether a scroll there is still under way (its scroll events say
	// nothing about where the person wants to be).
	let following = true;
	let chasing = false;

	// Where an instant scroll of ours left the feed. The browser reports
	// it later, when content may have grown; until the feed is somewhere
	// else, the person has not moved.
	let left_at: number | undefined;

	const view_of = (element: HTMLElement) => ({
		scroll_top: element.scrollTop,
		scroll_height: element.scrollHeight,
		client_height: element.clientHeight,
	});

	function to_bottom(smooth: boolean) {
		if (!scroller) return;

		const motion = smooth && !prefersReducedMotion.current;

		following = true;
		chasing = motion;
		scroller.scrollTo({
			top: scroller.scrollHeight,
			behavior: motion ? 'smooth' : 'instant',
		});
		left_at = motion ? undefined : scroller.scrollTop;
		unseen = false;
	}

	/** On the scrolling box: watches where the person is. */
	const scrolls: Attachment<HTMLElement> = (node) => {
		scroller = node;

		const on_scroll = () => {
			if (node.scrollTop === left_at) return;
			left_at = undefined;

			const near = near_bottom(view_of(node));

			if (chasing && !near) return;
			chasing = false;
			following = near;

			if (near) unseen = false;
		};

		// Content that grew while a smooth scroll was under way moved the
		// bottom past where it was headed: go on to the new bottom.
		const on_end = () => {
			if (chasing && !near_bottom(view_of(node))) {
				to_bottom(true);

				return;
			}

			chasing = false;
			on_scroll();
		};

		// The person scrolling takes over from a scroll of ours.
		const taken = () => {
			chasing = false;
		};

		const inputs = ['wheel', 'touchmove', 'keydown', 'pointerdown'];

		node.addEventListener('scroll', on_scroll, { passive: true });
		node.addEventListener('scrollend', on_end);

		for (const input of inputs)
			node.addEventListener(input, taken, { passive: true });

		// Opening a room starts at its latest message.
		const opened = requestAnimationFrame(() => to_bottom(false));

		return () => {
			cancelAnimationFrame(opened);
			node.removeEventListener('scroll', on_scroll);
			node.removeEventListener('scrollend', on_end);

			for (const input of inputs)
				node.removeEventListener(input, taken);
		};
	};

	/** On the content: follows it as it grows. */
	const grows: Attachment<HTMLElement> = (node) => {
		// Only growth counts: a narrower window re-wraps the same messages.
		let height = node.offsetHeight;
		// Read once, untracked: the attachment must not rerun as it grows.
		let seen = untrack(() => count);

		const observer = new ResizeObserver(() => {
			const now = node.offsetHeight;
			const added = now > height;

			height = now;

			if (!added) return;

			const news = count > seen;

			seen = count;

			if (following) to_bottom(true);
			else if (news) unseen = true;
		});

		observer.observe(node);

		return () => observer.disconnect();
	};
</script>

<!-- It fills what its flex column leaves and scrolls inside it. The
     layout is inline so it holds in component tests too, which load
     no stylesheet. -->
<div
	class="relative min-w-0"
	style="flex: 1 1 0%; min-height: 0; overflow-y: auto; overscroll-behavior: contain; overflow-anchor: none"
	data-testid="room-feed"
	{@attach scrolls}
>
	<div class="flex min-w-0 flex-col gap-6 pe-1 pb-2" {@attach grows}>
		{@render children()}
	</div>
	{#if unseen}
		<div
			transition:slide_open
			class="sticky bottom-2 z-10 flex justify-center"
		>
			<Button
				size="sm"
				variant="secondary"
				class="shadow-md"
				onclick={() => to_bottom(true)}
			>
				{room_copy.new_messages}<ArrowDownIcon />
			</Button>
		</div>
	{/if}
</div>

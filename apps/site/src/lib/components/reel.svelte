<!-- A silent video of the app in the visitor's theme. It plays while it is the one nearest the middle of the screen, unless they asked for less motion. -->
<script lang="ts">
	import { reel_copy, type ReelName } from '#lib/messaging.ts';
	import { add_reel, pick_reel } from '#lib/reel-stage.ts';
	import { reel_files, themes } from '#lib/reels.ts';
	import PauseIcon from '@lucide/svelte/icons/pause';
	import PlayIcon from '@lucide/svelte/icons/play';
	import { Button } from '@werkerai/ui/button';
	import { prefersReducedMotion } from 'svelte/motion';

	let { name, label }: { name: ReelName; label: string } = $props();

	let playing = $state(false);

	/** What the visitor chose with the button; it wins over scrolling. */
	let chosen = $state<'play' | 'pause' | null>(null);

	const may_play = () =>
		chosen === 'play' ||
		(chosen === null && !prefersReducedMotion.current);

	const on_stage = (video: HTMLVideoElement) =>
		add_reel({ video, may_play });

	let frame: HTMLElement;

	function toggle() {
		chosen = playing ? 'pause' : 'play';

		// The other theme's video is not displayed.
		const shown = [...frame.querySelectorAll('video')].find(
			(video) => video.offsetHeight > 0,
		);

		if (!shown) return;

		if (chosen === 'pause') shown.pause();
		else pick_reel(shown);
	}
</script>

<div
	bind:this={frame}
	class="group relative overflow-hidden rounded-xl border bg-card shadow-2xl shadow-foreground/10"
>
	{#each themes as theme (theme)}
		{@const files = reel_files(name, theme)}
		<div
			class={[
				'relative aspect-video',
				theme === 'light' ? 'dark:hidden' : 'hidden dark:block',
			]}
		>
			<!-- Not the video's poster: that loads in the hidden theme too. -->
			<img
				src={files.still}
				alt=""
				width="1280"
				height="720"
				loading="lazy"
				class="absolute inset-0 size-full"
			/>
			<video
				{@attach on_stage}
				src={files.video}
				aria-label={label}
				muted
				loop
				playsinline
				preload="none"
				class="absolute inset-0 size-full"
				onplay={() => (playing = true)}
				onpause={() => (playing = false)}
			></video>
		</div>
	{/each}
	<Button
		variant="secondary"
		size="icon-sm"
		class="absolute right-3 bottom-3 opacity-70 group-hover:opacity-100 focus-visible:opacity-100"
		aria-label={playing ? reel_copy.pause : reel_copy.play}
		onclick={toggle}
	>
		{#if playing}<PauseIcon />{:else}<PlayIcon />{/if}
	</Button>
</div>

<!-- A scene of `apps/reels`: the app's own pages with made-up data, running in the page. The one nearest the middle of the screen runs, unless the visitor asked for less motion. -->
<script lang="ts">
	import {
		camera_transform,
		stages,
		type ReelWindow,
	} from '#lib/live-reel-camera.ts';
	import { add_live_reel } from '#lib/live-reel-stage.ts';
	import { reel_copy, type ReelName } from '#lib/messaging.ts';
	import { reel_page, reel_still, themes } from '#lib/reels.ts';
	import PauseIcon from '@lucide/svelte/icons/pause';
	import PlayIcon from '@lucide/svelte/icons/play';
	import { Button } from '@werkerai/ui/button';
	import { IsMobile } from '@werkerai/ui/hooks/is-mobile';
	import { mode } from 'mode-watcher';
	import { prefersReducedMotion } from 'svelte/motion';

	let { name, label }: { name: ReelName; label: string } = $props();

	/** Wait after the end of the scene before it plays again. */
	const restart_after = 2000;

	/** Give up on a stage that has not started by then. */
	const start_within = 20000;

	/** Below Tailwind's `sm`, as the markup's `sm:` and `<source>`. */
	const narrow = new IsMobile(640);

	const shape = $derived(narrow.current ? 'tall' : 'wide');
	const stage = $derived(stages[shape]);

	let near = $state(false);
	let chosen = $state<'play' | 'pause' | null>(null);
	let failed = $state(false);
	let ready = $state(false);
	let round = $state(0);
	let frame_width = $state(640);

	const fit = $derived(frame_width / stage.width);

	const theme = $derived(mode.current === 'dark' ? 'dark' : 'light');

	/** It was running here, so a pause holds it instead of ending it. */
	let begun = $state(false);

	const wanted = $derived(
		chosen === 'play' ||
			(chosen === null && !prefersReducedMotion.current),
	);

	const live = $derived(near && !failed && (wanted || begun));

	/** Keeps the frame's scale, and says when it is the one nearest the middle. */
	function track(frame: HTMLElement) {
		const resized = new ResizeObserver(() => {
			frame_width = frame.clientWidth;
		});

		resized.observe(frame);

		const removed = add_live_reel({
			frame,
			set_near: (value) => {
				near = value;

				if (!value) begun = false;
			},
		});

		return () => {
			resized.disconnect();
			removed();
		};
	}

	/** Follows the stage's camera for as long as the iframe is there. */
	function play(iframe: HTMLIFrameElement) {
		const wrap = iframe.parentElement;

		let ended = 0;
		let frame_id = 0;
		const started = performance.now();

		const done = async () => {
			ended = performance.now();
		};

		const fail = async (message: string) => {
			console.error('[live-reel]', name, message);
			failed = true;
		};

		const tick = () => {
			frame_id = requestAnimationFrame(tick);
			// The window is replaced when the stage's page loads, so the
			// hooks are set on every frame until they are there.
			const win: ReelWindow | null = iframe.contentWindow;

			if (!win) return;

			if (win.__reel_done !== done) win.__reel_done = done;

			if (win.__reel_failed !== fail) win.__reel_failed = fail;

			if (!win.__reel?.ready) {
				if (performance.now() - started > start_within)
					void fail('The stage did not start.');

				return;
			}

			ready = true;
			begun = true;

			if (wanted) win.__reel.resume();
			else win.__reel.pause();

			if (
				ended &&
				wanted &&
				performance.now() - ended > restart_after
			) {
				ready = false;
				round++;

				return;
			}

			if (wrap)
				wrap.style.transform = camera_transform(
					stage,
					fit,
					win.__reel.camera,
				);
		};

		tick();

		return () => {
			cancelAnimationFrame(frame_id);
			ready = false;
		};
	}

	const toggle = () => {
		chosen = live && wanted ? 'pause' : 'play';
		failed = false;
	};
</script>

<figure
	{@attach track}
	aria-label={label}
	class="group relative m-0 overflow-hidden rounded-xl border bg-card shadow-2xl shadow-foreground/10"
>
	<div class="relative aspect-390/600 sm:aspect-video">
		{#each themes as still_theme (still_theme)}
			<picture>
				<source
					media="(width < 640px)"
					srcset={reel_still(name, 'tall', still_theme)}
				/>
				<img
					src={reel_still(name, 'wide', still_theme)}
					alt=""
					width={stages.wide.width}
					height={stages.wide.height}
					loading="lazy"
					class={[
						'absolute inset-0 size-full',
						// Never seen through the reel.
						ready && 'invisible',
						still_theme === 'light'
							? 'dark:hidden'
							: 'hidden dark:block',
					]}
				/>
			</picture>
		{/each}
		{#if live}
			{#key `${theme}-${shape}-${round}`}
				<div
					class={[
						'pointer-events-none absolute top-0 left-0 origin-top-left',
						ready ? 'opacity-100' : 'opacity-0',
					]}
					style:width="{stage.width}px"
					style:height="{stage.height}px"
					style:transform={camera_transform(stage, fit)}
					aria-hidden="true"
				>
					<iframe
						{@attach play}
						title=""
						src={reel_page(name, theme)}
						tabindex="-1"
						inert
						aria-hidden="true"
						class="pointer-events-none block border-0"
						width={stage.width}
						height={stage.height}
					></iframe>
				</div>
			{/key}
		{/if}
	</div>
	<Button
		variant="secondary"
		size="icon-sm"
		class="absolute right-3 bottom-3 opacity-70 group-hover:opacity-100 focus-visible:opacity-100"
		aria-label={live && wanted ? reel_copy.pause : reel_copy.play}
		onclick={toggle}
	>
		{#if live && wanted}<PauseIcon />{:else}<PlayIcon />{/if}
	</Button>
</figure>

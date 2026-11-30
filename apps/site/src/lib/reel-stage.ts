import { nearest_reel } from './nearest-reel.ts';

/** A reel on the page: one video, of the theme that is shown. */
type Reel = {
	readonly video: HTMLVideoElement;
	/** Whether it may start without being asked. */
	readonly may_play: () => boolean;
};

const reels = new Set<Reel>();

// The one the visitor started with its button. It stays the one that
// plays until it is off the screen.
let picked: HTMLVideoElement | undefined;
let queued = false;

const box_of = ({ video }: Reel) => {
	const { top, bottom, height } = video.getBoundingClientRect();

	return { top, bottom, height };
};

/** Plays the reel nearest the middle of the screen, and no other. */
function settle() {
	queued = false;

	// The other theme's video is not displayed and has no height.
	const shown = [...reels].filter((reel) => box_of(reel).height > 0);

	const on_screen = shown.find(({ video }) => video === picked);

	if (
		!on_screen ||
		box_of(on_screen).bottom < 0 ||
		box_of(on_screen).top > innerHeight
	)
		picked = undefined;

	const near = nearest_reel(shown.map(box_of), innerHeight);

	const next =
		picked ?? (near === undefined ? undefined : shown[near]?.video);

	for (const { video, may_play } of reels) {
		if (video !== next) video.pause();
		else if (video.paused && may_play()) {
			// Refused when the browser blocks autoplay: the still stays.
			video.play().catch(() => {});
		}
	}
}

function queue() {
	if (queued) return;
	queued = true;
	requestAnimationFrame(settle);
}

/** Puts a reel on the page; returns what takes it off again. */
export function add_reel(reel: Reel) {
	// The theme can change under a visitor: the other video then shows.
	const resized = new ResizeObserver(queue);

	if (!reels.size) {
		addEventListener('scroll', queue, { passive: true });
		addEventListener('resize', queue);
	}

	reels.add(reel);
	resized.observe(reel.video);
	queue();

	return () => {
		resized.disconnect();
		reels.delete(reel);

		if (reels.size) return;
		removeEventListener('scroll', queue);
		removeEventListener('resize', queue);
	};
}

/** The visitor started this one. */
export function pick_reel(video: HTMLVideoElement) {
	picked = video;
	queue();
}

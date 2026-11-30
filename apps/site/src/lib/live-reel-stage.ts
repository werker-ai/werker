import { nearest_reel } from './nearest-reel.ts';

/** A live reel on the page, and what tells it whether it is the one. */
type LiveReel = {
	readonly frame: HTMLElement;
	readonly set_near: (near: boolean) => void;
};

const reels = new Set<LiveReel>();
let queued = false;

/** Marks the reel nearest the middle of the screen, and no other. */
function settle() {
	queued = false;

	const all = [...reels];

	const boxes = all.map(({ frame }) => {
		const { top, bottom, height } = frame.getBoundingClientRect();

		return { top, bottom, height };
	});

	const near = nearest_reel(boxes, innerHeight);

	all.forEach((reel, index) => reel.set_near(index === near));
}

function queue() {
	if (queued) return;
	queued = true;
	requestAnimationFrame(settle);
}

/** Puts a live reel on the page; returns what takes it off again. */
export function add_live_reel(reel: LiveReel) {
	if (!reels.size) {
		addEventListener('scroll', queue, { passive: true });
		addEventListener('resize', queue);
	}

	reels.add(reel);
	queue();

	return () => {
		reels.delete(reel);
		queue();

		if (reels.size) return;
		removeEventListener('scroll', queue);
		removeEventListener('resize', queue);
	};
}

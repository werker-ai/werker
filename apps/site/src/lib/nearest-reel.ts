type Box = {
	readonly top: number;
	readonly bottom: number;
	readonly height: number;
};

/** How much of a reel must be on screen before it plays. */
const least_shown = 0.35;

/**
 * Which reel should play: the one whose middle is nearest the middle
 * of the screen, among those with enough of them on it.
 */
export function nearest_reel(
	boxes: readonly Box[],
	screen: number,
): number | undefined {
	const away = ({ top, bottom }: Box) =>
		Math.abs((top + bottom) / 2 - screen / 2);

	const shown = ({ top, bottom, height }: Box) =>
		height > 0 &&
		(Math.min(bottom, screen) - Math.max(top, 0)) / height >=
			least_shown;

	const nearest = boxes
		.filter(shown)
		.toSorted((a, b) => away(a) - away(b))[0];

	return nearest && boxes.indexOf(nearest);
}

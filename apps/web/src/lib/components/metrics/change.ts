import { metrics_copy as copy } from '#lib/messaging.js';

/** How a metric's change reads on its tile. */
export type ShownChange = {
	text: string;
	up: boolean;
	tone: 'good' | 'bad' | 'neutral';
	title: string;
};

/** A share as a whole percentage without a sign: 0.126 is "13%". */
const whole = (share: number) =>
	`${Math.round(Math.abs(share) * 100)}`;

/** Whether moving this way is good, given which way is better. */
function tone_of(
	better: 'up' | 'down' | null,
	up: boolean,
): ShownChange['tone'] {
	if (better === null) return 'neutral';

	return (better === 'up') === up ? 'good' : 'bad';
}

/**
 * A change as it is shown, or null when there is none to show: none
 * was worked out, or it rounds to nothing.
 *
 * - `better`: which direction is good; `null` for a figure that is
 *   neither (volume).
 * - `points`: the change is in points of a rate, not a share.
 */
export function shown_change(
	change: number | null,
	options: {
		better: 'up' | 'down' | null;
		points?: boolean;
		title: string;
	},
): ShownChange | null {
	if (change === null || whole(change) === '0') return null;
	const up = change > 0;

	return {
		text: options.points
			? copy.points(whole(change))
			: `${whole(change)}%`,
		up,
		tone: tone_of(options.better, up),
		title: options.title,
	};
}

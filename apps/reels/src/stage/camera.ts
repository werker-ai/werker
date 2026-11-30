/** The viewport every scene is laid out in, in CSS pixels. */
export const frame = { width: 1280, height: 720 };

/** Where the camera looks: a middle point, and how close. */
export type Camera = { x: number; y: number; zoom: number };

export type Box = {
	readonly x: number;
	readonly y: number;
	readonly width: number;
	readonly height: number;
};

export const whole_frame: Camera = {
	x: frame.width / 2,
	y: frame.height / 2,
	zoom: 1,
};

/** Space left around an element the camera frames. */
const margin = 24;

const clamp = (value: number, least: number, most: number) =>
	Math.max(least, Math.min(most, value));

/** The part of a box that is in the frame. */
const in_frame = ({ x, y, width, height }: Box): Box => {
	const left = clamp(x, 0, frame.width);
	const top = clamp(y, 0, frame.height);

	return {
		x: left,
		y: top,
		width: clamp(x + width, 0, frame.width) - left,
		height: clamp(y + height, 0, frame.height) - top,
	};
};

/**
 * The camera on a box: as close as asked, but never so close that part
 * of the box is cut off.
 */
export function camera_on(box: Box, closest: number): Camera {
	const seen = in_frame(box);

	if (seen.width <= 0 || seen.height <= 0) return whole_frame;

	const zoom = Math.max(
		1,
		Math.min(
			closest,
			frame.width / (seen.width + margin * 2),
			frame.height / (seen.height + margin * 2),
		),
	);

	// As the picture is cut: it never shows past the frame's edges.
	const half_width = frame.width / zoom / 2;
	const half_height = frame.height / zoom / 2;

	return {
		x: clamp(
			seen.x + seen.width / 2,
			half_width,
			frame.width - half_width,
		),
		y: clamp(
			seen.y + seen.height / 2,
			half_height,
			frame.height - half_height,
		),
		zoom,
	};
}

/** Whether the camera shows a point, with room around it. */
export const shows = (
	{ x, y, zoom }: Camera,
	point: { readonly x: number; readonly y: number },
) =>
	Math.abs(point.x - x) <= frame.width / zoom / 2 - margin &&
	Math.abs(point.y - y) <= frame.height / zoom / 2 - margin;

/** The camera part of the way, `at` 0 to 1, between two others. */
export const between = (
	from: Camera,
	to: Camera,
	at: number,
): Camera => ({
	x: from.x + (to.x - from.x) * at,
	y: from.y + (to.y - from.y) * at,
	zoom: from.zoom + (to.zoom - from.zoom) * at,
});

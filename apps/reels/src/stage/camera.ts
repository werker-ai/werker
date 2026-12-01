/** The viewports a scene is laid out in, in CSS pixels. */
export const frames = {
	wide: { width: 1280, height: 720 },
	/** The app as on a phone. The camera stays on the whole of it. */
	tall: { width: 390, height: 600 },
};

export type Shape = keyof typeof frames;

export const shapes: readonly Shape[] = ['wide', 'tall'];

/** The only one the camera moves in. */
const frame = frames.wide;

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

/** Space a point needs around it to count as shown. */
const margin = 24;

const clamp = (value: number, least: number, most: number) =>
	Math.max(least, Math.min(most, value));

/** The camera on the middle of a box, as close as asked. */
export function camera_on(box: Box, zoom: number): Camera {
	// As the picture is cut: it never shows past the frame's edges.
	const half_width = frame.width / zoom / 2;
	const half_height = frame.height / zoom / 2;

	return {
		x: clamp(
			box.x + box.width / 2,
			half_width,
			frame.width - half_width,
		),
		y: clamp(
			box.y + box.height / 2,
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

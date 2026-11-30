import { expect, test } from 'vitest';
import { between, camera_on, shows, whole_frame } from './camera.ts';

test('the camera is centred on a small box, as close as asked', () => {
	expect(
		camera_on({ x: 590, y: 340, width: 100, height: 40 }, 1.5),
	).toEqual({ x: 640, y: 360, zoom: 1.5 });
});

test('it backs off so that all of a large box is shown', () => {
	const camera = camera_on(
		{ x: 200, y: 100, width: 800, height: 500 },
		3,
	);

	expect(camera.zoom).toBeLessThan(1.4);
	expect(shows(camera, { x: 200, y: 100 })).toBe(true);
	expect(shows(camera, { x: 1000, y: 600 })).toBe(true);
});

test('only the part of a box inside the frame is framed', () => {
	expect(
		camera_on({ x: 0, y: 0, width: 1280, height: 4000 }, 2),
	).toEqual(whole_frame);

	expect(
		camera_on({ x: 300, y: 900, width: 100, height: 100 }, 2),
	).toEqual(whole_frame);
});

test('it never looks past the edges of the frame', () => {
	expect(
		camera_on({ x: 0, y: 0, width: 100, height: 40 }, 2),
	).toEqual({ x: 320, y: 180, zoom: 2 });
});

test('a point at the edge of the picture is not shown', () => {
	const camera = { x: 320, y: 180, zoom: 2 };

	expect(shows(camera, { x: 320, y: 180 })).toBe(true);
	expect(shows(camera, { x: 639, y: 180 })).toBe(false);
});

test('a move goes from one camera to the other', () => {
	const to = { x: 320, y: 180, zoom: 2 };

	expect(between(whole_frame, to, 0)).toEqual(whole_frame);
	expect(between(whole_frame, to, 1)).toEqual(to);
});

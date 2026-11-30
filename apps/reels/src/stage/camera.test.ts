import { expect, test } from 'vitest';
import { between, camera_on, shows, whole_frame } from './camera.ts';

test('the camera is on the middle of a box, as close as asked', () => {
	expect(
		camera_on({ x: 590, y: 340, width: 100, height: 40 }, 1.5),
	).toEqual({ x: 640, y: 360, zoom: 1.5 });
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

/** The stage's camera, in the pixels its scene is laid out in. */
export type Camera = { x: number; y: number; zoom: number };

/** The sizes a scene is laid out in (`apps/reels`, `camera.ts`). */
export const stages = {
	wide: { width: 1280, height: 720 },
	/** On a phone. */
	tall: { width: 390, height: 488 },
};

export type Shape = keyof typeof stages;

/** What the stage's window exposes to whoever is playing it. */
export type ReelWindow = Window & {
	__reel?: {
		camera: Camera;
		ready: boolean;
		pause: () => void;
		resume: () => void;
	};
	__reel_ready?: () => Promise<void>;
	__reel_done?: () => Promise<void>;
	__reel_failed?: (message: string) => Promise<void>;
};

const clamp = (value: number, max: number) =>
	Math.max(0, Math.min(max, value));

/**
 * The CSS transform that shows the stage's frame, scaled by
 * `fit` to the frame it is in, through the camera. It never
 * shows past the stage's edges.
 */
export function camera_transform(
	stage: { width: number; height: number },
	fit: number,
	camera?: Camera,
) {
	if (!camera) return `scale(${fit})`;

	const left = clamp(
		camera.x - stage.width / camera.zoom / 2,
		stage.width - stage.width / camera.zoom,
	);

	const top = clamp(
		camera.y - stage.height / camera.zoom / 2,
		stage.height - stage.height / camera.zoom,
	);

	return `scale(${fit * camera.zoom}) translate(${-left}px, ${-top}px)`;
}

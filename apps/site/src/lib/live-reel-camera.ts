/** The stage's camera, in the 1280x720 pixels scenes are laid out in. */
export type Camera = { x: number; y: number; zoom: number };

/** The size every scene is laid out in. */
export const stage = { width: 1280, height: 720 };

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
 * The CSS transform that shows the stage's 1280x720 frame, scaled by
 * `fit` to the frame it is in, through the camera. The same clamping
 * as the recorder in apps/reels/record.ts.
 */
export function camera_transform(fit: number, camera?: Camera) {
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

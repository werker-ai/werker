import type { Shape } from '#lib/live-reel-camera.ts';
import type { ReelName } from '#lib/messaging.ts';

const stills = import.meta.glob<string>('./reels/*.webp', {
	eager: true,
	import: 'default',
	query: '?url',
});

export const themes = ['light', 'dark'] as const;

export type Theme = (typeof themes)[number];

/** A reel's first frame, shown until the reel runs. */
export function reel_still(
	name: ReelName,
	shape: Shape,
	theme: Theme,
) {
	const still = stills[`./reels/${name}-${shape}-${theme}.webp`];

	if (!still)
		throw new Error(
			`No ${shape} ${theme} still of ${name}. Run pnpm reels:stills.`,
		);

	return still;
}

/** The scene itself, built by `pnpm reels:build` (`apps/reels`). */
export const reel_page = (name: ReelName, theme: Theme) =>
	`/reels/build/index.html?scene=${name}&theme=${theme}`;

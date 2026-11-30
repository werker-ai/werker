import type { ReelName } from '#lib/messaging.ts';

const stills = import.meta.glob<string>('./reels/*.jpg', {
	eager: true,
	import: 'default',
	query: '?url',
});

export const themes = ['light', 'dark'] as const;

export type Theme = (typeof themes)[number];

/** A reel's still, shown until the reel runs. */
export function reel_still(name: ReelName, theme: Theme) {
	const still = stills[`./reels/${name}-${theme}.jpg`];

	if (!still)
		throw new Error(
			`No ${theme} still of ${name}. Run pnpm reels:publish ${name}.`,
		);

	return still;
}

/** The scene itself, built by `pnpm reels:build` (`apps/reels`). */
export const reel_page = (name: ReelName, theme: Theme) =>
	`/reels/build/index.html?scene=${name}&theme=${theme}`;

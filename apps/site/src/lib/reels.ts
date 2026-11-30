import type { ReelName } from '#lib/messaging.ts';

const videos = import.meta.glob<string>('./reels/*.mp4', {
	eager: true,
	import: 'default',
	query: '?url',
});

const stills = import.meta.glob<string>('./reels/*.jpg', {
	eager: true,
	import: 'default',
	query: '?url',
});

export const themes = ['light', 'dark'] as const;

/**
 * A reel's video and its still, recorded by `apps/reels`. Their
 * addresses are hashed, so a new recording is never read from a cache.
 */
export function reel_files(
	name: ReelName,
	theme: (typeof themes)[number],
) {
	const video = videos[`./reels/${name}-${theme}.mp4`];
	const still = stills[`./reels/${name}-${theme}.jpg`];

	if (!video || !still)
		throw new Error(
			`No ${theme} reel ${name}. Run pnpm reels:publish ${name}.`,
		);

	return { video, still };
}

/** The reels `apps/reels` records; the names are its scenes. */
export type ReelName =
	| 'create-agent'
	| 'create-workflow'
	| 'create-factory'
	| 'factory-team'
	| 'factory-work'
	| 'factory-preview';

export const reel_copy = {
	play: 'Play the video',
	pause: 'Pause the video',
	note: 'Recorded from the app, sped up, with made-up data.',
} as const;

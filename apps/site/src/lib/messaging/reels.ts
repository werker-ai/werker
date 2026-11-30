/** The reels; the names are the scenes of `apps/reels`. */
export type ReelName =
	| 'create-agent'
	| 'create-workflow'
	| 'create-factory'
	| 'factory-team'
	| 'factory-work'
	| 'factory-preview';

export const reel_copy = {
	play: 'Play the demo',
	pause: 'Pause the demo',
	note: 'The real app, sped up, with made-up data.',
} as const;

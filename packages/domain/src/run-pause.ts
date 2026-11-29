import type { NeedState } from './agents.ts';
import type { StepOutput } from './runs.ts';
import type { SavedOffer } from './saved-offers.ts';
import type { CreationQuestion, Shaping } from './shaping.ts';

/**
 * Where a run stopped for input (`runs.pause`): the step that asked,
 * what it asked, the outputs before it, and the user's answer once
 * given. When creation asked, before any step exists, `index` is -1
 * and `questions` holds what it asked, one per field.
 */
export type RunPause = {
	readonly index: number;
	readonly questions?: readonly CreationQuestion[];
	/**
	 * The work being created needs these, which are not set up: nothing
	 * is saved, and creation plans again when the run is continued.
	 */
	readonly setup?: readonly NeedState[];
	/** Where shaping stands, while creation shapes the work. */
	readonly shaping?: Shaping;
	/**
	 * Saved work that already does what was asked, offered before
	 * anything is made; the person runs one or makes something new.
	 */
	readonly offers?: readonly SavedOffer[];
	readonly needs: string;
	readonly outputs: readonly StepOutput[];
	readonly answer?: string;
	/** Earlier answered questions from this step, oldest first. */
	readonly history?: readonly {
		readonly needs: string;
		readonly answer: string;
	}[];
};

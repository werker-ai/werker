import type { Handlers } from '../kit/handlers.ts';
import type { Director } from './director.svelte.ts';

export type Scene = {
	/** First page, for example `/new`. */
	start: string;
	/** One handler per remote function, by name (kit/handlers.ts). */
	handlers: Handlers;
	/** The app's sidebar starts as icons; `true` keeps it open. */
	sidebar?: boolean;
	/** Extra page data for a path, over the defaults in defaults.ts. */
	data?: (pathname: string) => object;
	/** What happens. The reel ends when it resolves. */
	script: (director: Director) => Promise<void>;
};

/** What the recorder does with the real mouse and keyboard. */
export type Input =
	| { type: 'move'; x: number; y: number }
	| { type: 'down' }
	| { type: 'up' }
	| { type: 'key'; key: string };

declare global {
	interface Window {
		/** Set once the stage is mounted; the recorder reads its camera. */
		__reel?: Director;
		/** Exposed by the recorder; absent in a preview. */
		__reel_input?: (input: Input) => Promise<void>;
		__reel_ready?: () => Promise<void>;
		__reel_done?: () => Promise<void>;
		__reel_failed?: (message: string) => Promise<void>;
	}
}

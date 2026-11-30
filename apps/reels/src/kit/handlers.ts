/** What a page sends to a remote function: plain data. */
export type Sent =
	| string
	| number
	| boolean
	| null
	| undefined
	| File
	| readonly Sent[]
	| { readonly [key: string]: Sent };

type Settled = object | string | number | boolean | null | undefined;

/** What a remote function gives back. */
export type Answer = Settled | void | Promise<Settled | void>;

/**
 * Answers one remote function. Its input is what that function's own
 * schema accepts, which the scene states.
 */
export type Handler = (input: never) => Answer;

export type Handlers = Readonly<Record<string, Handler>>;

let handlers: Handlers = {};

const missing = new Set<string>();

export const set_handlers = (next: Handlers) => {
	handlers = next;
};

/** Asks the scene. A function it does not handle is named once. */
export const ask = (name: string, input?: Sent): Answer => {
	const handler = handlers[name];

	if (!handler && !missing.has(name)) {
		missing.add(name);
		console.warn(`[reel] no handler for ${name}`);
	}

	// SAFETY: the app calls `name` with what its schema accepts, and the
	// scene wrote the handler for that schema.
	return handler?.(input as never);
};

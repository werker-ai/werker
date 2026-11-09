import { getContext, setContext } from 'svelte';

/** iPadOS Safari reports itself as a Mac, which suits: both use ⌘. */
export function is_apple(user_agent: string | null) {
	return /Macintosh|Mac OS X|iPhone|iPad|iPod/.test(user_agent ?? '');
}

/** Labels a modifier shortcut for the platform, e.g. `⌘K` or `Ctrl K`. */
export type Shortcut = (key: string) => string;

const context_key = Symbol('shortcut');

export function shortcut_label(apple: boolean): Shortcut {
	return (key) => (apple ? `⌘${key}` : `Ctrl ${key}`);
}

/**
 * Set from the request's user agent (see routes/(app)/+layout.server.ts)
 * so the label is right on first paint.
 */
export function provide_shortcut(apple: boolean) {
	return setContext(context_key, shortcut_label(apple));
}

/** Falls back to Ctrl where no layout provides one, such as tests. */
export function use_shortcut(): Shortcut {
	return (
		getContext<Shortcut | undefined>(context_key) ??
		shortcut_label(false)
	);
}

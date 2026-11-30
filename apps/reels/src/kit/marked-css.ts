/** Set on what the reel's cursor is over, and on all it is inside. */
export const hover_mark = 'data-reel-hover';

/** Set on the field the reel is typing into. */
export const focus_mark = 'data-reel-focus';

// Not inside a class name (`.hover\:x`) or a media query (`hover:hover`).
const pseudo = (name: string) =>
	new RegExp(`(?<!\\\\|hover):${name}(?![\\w-])`, 'g');

const marked = [
	[pseudo('hover'), `:is(:hover,[${hover_mark}])`],
	[pseudo('focus-visible'), `:is(:focus-visible,[${focus_mark}])`],
	[
		pseudo('focus-within'),
		`:is(:focus-within,:has([${focus_mark}]))`,
	],
	[pseudo('focus'), `:is(:focus,[${focus_mark}])`],
] as const;

/**
 * Lets a mark stand in for the real state: a reel has no mouse of its
 * own, and may not take focus from the page it is on.
 */
export const marked_css = (css: string) =>
	marked.reduce(
		(text, [state, replacement]) => text.replace(state, replacement),
		css,
	);

/** iPadOS Safari reports itself as a Mac, which suits: both use ⌘. */
export function is_apple(user_agent: string | null) {
	return /Macintosh|Mac OS X|iPhone|iPad|iPod/.test(user_agent ?? '');
}

/** Labels a modifier shortcut for the platform, e.g. `⌘K` or `Ctrl K`. */
export function shortcut_label(apple: boolean) {
	return (key: string) => (apple ? `⌘${key}` : `Ctrl ${key}`);
}

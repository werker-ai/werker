/**
 * A factory's description split for its page: the first paragraph is
 * the one line of purpose under its name; the rest, when there is any,
 * shows under Brief.
 */
export function purpose(description: string) {
	const paragraphs = description
		.split(/\n\s*\n/)
		.map((part) => part.trim())
		.filter(Boolean);

	return {
		line: paragraphs[0] ?? '',
		rest: paragraphs.slice(1).join('\n\n'),
	};
}

/** The description with its first paragraph changed to `line`; the rest stays. */
export function with_line(description: string, line: string) {
	return [line.trim(), purpose(description).rest]
		.filter(Boolean)
		.join('\n\n');
}

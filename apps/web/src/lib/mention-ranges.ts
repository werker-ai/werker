/**
 * Where a composer's text has a recognised `@` mention, so the layer
 * behind the text box can show each one as a badge
 * (components/composer/mention-mirror.svelte). A mention starts a
 * word, as the `@` menu needs (trigger-menu.ts), and its handle is
 * whole: `@lead` in `@leader` is not one.
 */

// `@` at the start of a word, and the whole handle after it.
const mention = /(?:^|(?<=[\s(]))@([\p{L}\p{N}_-]+)/gu;

export type MentionRange = {
	/** Where its `@` is. */
	start: number;
	/** Just after its last character. */
	end: number;
};

/** A run of the text: a mention, or the plain text between them. */
export type MentionSegment = {
	text: string;
	mention: boolean;
};

/**
 * The mentions in `text` whose handle, ignoring case, is one of
 * `handles`, in order. A handle is matched as a whole word.
 */
export function mention_ranges(
	text: string,
	handles: Iterable<string>,
): MentionRange[] {
	const known = new Set(
		[...handles].map((handle) => handle.toLowerCase()),
	);

	if (!known.size) return [];

	return [...text.matchAll(mention)].flatMap((match) => {
		const typed = match[1] ?? '';
		const end = match.index + 1 + typed.length;

		return known.has(typed.toLowerCase())
			? [{ start: match.index, end }]
			: [];
	});
}

/** `text` cut at the mentions, every character in exactly one segment. */
export function mention_segments(
	text: string,
	handles: Iterable<string>,
): MentionSegment[] {
	const segments: MentionSegment[] = [];
	let at = 0;

	for (const range of mention_ranges(text, handles)) {
		if (range.start > at)
			segments.push({
				text: text.slice(at, range.start),
				mention: false,
			});

		segments.push({
			text: text.slice(range.start, range.end),
			mention: true,
		});
		at = range.end;
	}

	if (at < text.length)
		segments.push({ text: text.slice(at), mention: false });

	return segments;
}

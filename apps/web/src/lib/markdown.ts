import { Lexer, type Token } from 'marked';

/**
 * Markdown as tokens, for components to render. Nothing is turned into
 * HTML: raw HTML in the source stays text, so model output cannot
 * inject markup or scripts.
 */
export function markdown_tokens(text: string): Token[] {
	return Lexer.lex(text, { gfm: true });
}

/** A link target that is safe to follow, or null. */
export function safe_href(href: string) {
	const value = href.trim();

	if (value.startsWith('#')) return value;

	try {
		const url = new URL(value);

		return ['http:', 'https:', 'mailto:'].includes(url.protocol)
			? url.href
			: null;
	} catch {
		return null;
	}
}

/**
 * Paths and names the markdown shows with ```file blocks, as written
 * and as paths under /work.
 */
export function shown_files(text: string) {
	const shown = new Set<string>();

	for (const token of markdown_tokens(text)) {
		if (token.type !== 'code' || token.lang?.trim() !== 'file')
			continue;
		const path = (token as { text: string }).text.trim();
		shown.add(path);

		if (!path.startsWith('/'))
			shown.add(`/work/${path.replace(/^\.\//, '')}`);
	}

	return shown;
}

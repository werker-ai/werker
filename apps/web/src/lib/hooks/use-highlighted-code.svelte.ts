import {
	loadHighlighter,
	type Highlighter,
	type HighlightedLine,
} from '#lib/highlighter.js';
import { SvelteMap } from 'svelte/reactivity';

// Loaded highlighters by language, shared by every hook. Werker bans
// $effect in app code, so loading starts from the derived below
// instead of an effect, and the result arrives through this map.
const highlighters = new SvelteMap<string, Highlighter | null>();
const loading = new Set<string>();

function highlighterFor(lang: string): Highlighter | null {
	if (typeof window === 'undefined') return null;

	if (!highlighters.has(lang) && !loading.has(lang)) {
		loading.add(lang);
		loadHighlighter(lang)
			.then((next) => highlighters.set(lang, next))
			.catch(() => {})
			.finally(() => loading.delete(lang));
	}

	return highlighters.get(lang) ?? null;
}

/**
 * Highlights `code` in `language`. `current` holds one entry per line: a
 * plain string until the highlighter loads, then the line's tokens. Pass
 * each one to the `code` prop of a `CodeBlock.Line`.
 *
 * ```svelte
 * <script lang="ts">
 * 	const lines = useHighlightedCode(() => code, () => "json");
 * </script>
 *
 * {#each lines.current as line, index (index)}
 * 	<CodeBlock.Line code={line} />
 * {/each}
 * ```
 */
export function useHighlightedCode(
	value: () => string,
	language: () => string,
) {
	const lines = $derived.by((): HighlightedLine[] => {
		const raw = value();
		// A trailing newline would render as an extra empty line.
		const code = raw.endsWith('\n') ? raw.slice(0, -1) : raw;
		const highlighter = highlighterFor(language());

		// twinkleplop is fast enough to re-highlight the whole block when
		// streamed code grows.
		return highlighter
			? highlighter.highlight(code)
			: code.split('\n');
	});

	return {
		get current() {
			return lines;
		},
	};
}

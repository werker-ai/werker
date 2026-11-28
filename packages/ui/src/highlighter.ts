// Syntax highlighting for $lib/components/ui/code-block, using
// twinkleplop (https://twinkleplop.pngwn.at) in place of the shiki
// highlighter that shadcn-svelte ships. Colours come from
// @twinkleplop/theme-night-owl (Light Owl and Night Owl), imported by
// theme.css.
import { tokens_to_named, type LanguageFn } from '@twinkleplop/core';

// Add the languages you need. Each one loads the first time it is used.
const languages = {
	bash: () => import('@twinkleplop/bash'),
	css: () => import('@twinkleplop/css'),
	diff: () => import('@twinkleplop/diff'),
	html: () => import('@twinkleplop/html'),
	javascript: () => import('@twinkleplop/javascript'),
	json: () => import('@twinkleplop/json'),
	markdown: () => import('@twinkleplop/markdown'),
	python: () => import('@twinkleplop/python'),
	sql: () => import('@twinkleplop/sql'),
	svelte: () => import('@twinkleplop/svelte'),
	tsx: () => import('@twinkleplop/tsx'),
	typescript: () => import('@twinkleplop/typescript'),
	yaml: () => import('@twinkleplop/yaml'),
};

const aliases: Record<string, keyof typeof languages> = {
	js: 'javascript',
	md: 'markdown',
	py: 'python',
	sh: 'bash',
	shell: 'bash',
	shellscript: 'bash',
	ts: 'typescript',
	yml: 'yaml',
	zsh: 'bash',
};

function getLanguage(language: string) {
	const name = language.toLowerCase();

	if (name in languages) return name as keyof typeof languages;

	return aliases[name] ?? null;
}

// One highlighted token. Render it as a `<span>` with this class inside
// an element with the `twinkleplop` class.
export type HighlightedToken = {
	content: string;
	class?: string;
};

// A line of plain text, or the highlighted tokens of a line.
export type HighlightedLine = string | HighlightedToken[];

export type Highlighter = {
	highlight(code: string): HighlightedLine[];
};

// Splits twinkleplop's tokens into lines. Text between tokens (such as
// whitespace) has no class; a token that spans lines is split.
function toLines(
	code: string,
	tokenize: LanguageFn,
): HighlightedToken[][] {
	const lines: HighlightedToken[][] = [[]];

	const push = (text: string, type?: string) => {
		text.split('\n').forEach((part, index) => {
			if (index > 0) lines.push([]);

			if (part)
				lines[lines.length - 1].push({ content: part, class: type });
		});
	};

	let position = 0;

	for (const token of tokens_to_named(tokenize(code), code)) {
		if (token.start > position)
			push(code.slice(position, token.start));
		push(token.value, token.type);
		position = token.end;
	}

	if (position < code.length) push(code.slice(position));

	return lines;
}

// Loads a language and returns a highlighter for it, or null for a
// language that is not listed.
export async function loadHighlighter(
	language: string,
): Promise<Highlighter | null> {
	const lang = getLanguage(language);

	if (!lang) return null;
	const tokenize = (await languages[lang]()).tokenize();

	return { highlight: (code) => toLines(code, tokenize) };
}

// Returns the tokens of each line, or null for a language that is not
// listed.
export async function highlightCode(code: string, language: string) {
	const highlighter = await loadHighlighter(language);

	return highlighter ? highlighter.highlight(code) : null;
}

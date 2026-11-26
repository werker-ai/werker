import type { FaqEntry } from '#lib/structured-data.ts';
import { strip_frontmatter } from './markdown.ts';

/** Markdown as the plain text a person would read aloud. */
export const plain_text = (markdown: string) =>
	markdown
		.replace(/```[\s\S]*?```/g, ' ')
		.replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
		.replace(/[`*_]/g, '')
		.replace(/^\s*[-+]\s+/gm, '')
		.replace(/\s+/g, ' ')
		.trim();

/**
 * The questions of a page written as `## Question` headings, each with
 * the text under it as its answer. Text before the first heading is
 * the page's introduction and belongs to no question.
 */
export function faq_entries(source: string): FaqEntry[] {
	const [, ...sections] = strip_frontmatter(source).split(/^## /m);

	return sections.flatMap((section) => {
		const end = section.indexOf('\n');

		const question = (
			end < 0 ? section : section.slice(0, end)
		).trim();

		const answer = end < 0 ? '' : plain_text(section.slice(end));

		return question && answer ? [{ question, answer }] : [];
	});
}

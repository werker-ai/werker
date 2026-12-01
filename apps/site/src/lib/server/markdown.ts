/**
 * Pages and posts as markdown text, for readers that are programs:
 * `/how-it-works.md`, `/llms.txt` and `/llms-full.txt`. Server only,
 * so the source text is in no browser bundle.
 */
import { pages, posts, slug_of } from '#lib/content.ts';
import { doc_path, with_absolute_links } from '#lib/docs/links.ts';
import { absolute_url } from '#lib/site.ts';
import { doc_source, find_doc } from './docs.ts';

const page_sources = import.meta.glob<string>(
	'/src/content/pages/*.md',
	{ query: '?raw', import: 'default', eager: true },
);

const post_sources = import.meta.glob<string>(
	'/src/content/blog/*.md',
	{ query: '?raw', import: 'default', eager: true },
);

const by_slug = (sources: Record<string, string>) =>
	new Map(
		Object.entries(sources).map(([file, source]) => [
			slug_of(file),
			source,
		]),
	);

const page_text = by_slug(page_sources);
const post_text = by_slug(post_sources);

/** A page's source file, frontmatter included, or undefined. */
export const page_source = (slug: string) => page_text.get(slug);

/** A document's body: its source without the frontmatter block. */
export function strip_frontmatter(source: string) {
	const match = /^---\r?\n[\s\S]*?\r?\n---\r?\n?/.exec(source);

	return (match ? source.slice(match[0].length) : source).trim();
}

/** What every markdown document starts with: who it is and where it lives. */
export type DocumentHead = {
	readonly title: string;
	readonly description: string;
	readonly path: string;
	/** `Updated 2026-11-26`, or the published date of a post. */
	readonly dated: string;
};

/** A document as standalone markdown, with its title and address on top. */
export const standalone = (head: DocumentHead, source: string) =>
	[
		`# ${head.title}`,
		'',
		`> ${head.description}`,
		'',
		`Source: ${absolute_url(head.path)} (${head.dated})`,
		'',
		strip_frontmatter(source),
		'',
	].join('\n');

/** The page at `/<slug>` as markdown, or undefined for no such page. */
export function page_markdown(slug: string) {
	const page = pages.find((entry) => entry.slug === slug);
	const source = page_text.get(slug);

	if (!page || source === undefined) return undefined;

	return standalone(
		{
			title: page.title,
			description: page.description,
			path: `/${page.slug}`,
			dated: `updated ${page.updated}`,
		},
		source,
	);
}

/** The post at `/blog/<slug>` as markdown, or undefined for no such post. */
export function post_markdown(slug: string) {
	const post = posts.find((entry) => entry.slug === slug);
	const source = post_text.get(slug);

	if (!post || source === undefined) return undefined;

	return standalone(
		{
			title: post.title,
			description: post.description,
			path: `/blog/${post.slug}`,
			dated: `published ${post.published}`,
		},
		source,
	);
}

/** The doc at `/docs/<slug>` as markdown, or undefined for no such doc. */
export function doc_markdown(slug: string) {
	const doc = find_doc(slug);
	const source = doc_source(slug);

	if (!doc || source === undefined) return undefined;

	return standalone(
		{
			title: doc.title,
			description: doc.description,
			path: doc_path(slug),
			dated: `updated ${doc.updated}`,
		},
		// The title above is the doc's own first line.
		with_absolute_links(strip_frontmatter(source), slug).replace(
			/^# .*\n+/,
			'',
		),
	);
}

export const markdown_headers = {
	'content-type': 'text/markdown; charset=utf-8',
} as const;

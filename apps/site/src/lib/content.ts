/**
 * The site's pages and blog posts: markdown files in src/content,
 * compiled by mdsvex. This module reads only their frontmatter, so it
 * is cheap to import anywhere; the compiled documents load on demand.
 */
import type { Component } from 'svelte';
import * as v from 'valibot';

const iso_date = v.pipe(v.string(), v.isoDate());

// YAML reads an unquoted 2026-11-26 as a date; either way it is kept
// as the day's ISO string.
const day = v.union([
	iso_date,
	v.pipe(
		v.date(),
		v.transform((date) => date.toISOString().slice(0, 10)),
	),
]);

/** The most characters a description may have. */
const description_length = 200;

const page_frontmatter = v.object({
	title: v.pipe(v.string(), v.minLength(1)),
	description: v.pipe(
		v.string(),
		v.minLength(1),
		v.maxLength(description_length),
	),
	updated: day,
	/** Other names a reader may look for it by. */
	aliases: v.optional(v.array(v.string()), []),
});

const post_frontmatter = v.object({
	...page_frontmatter.entries,
	published: day,
});

export type PageMeta = v.InferOutput<typeof page_frontmatter> & {
	readonly slug: string;
};

export type PostMeta = v.InferOutput<typeof post_frontmatter> & {
	readonly slug: string;
};

// Frontmatter alone (`?metadata`): mdsvex compiles nothing for it.
// What a file holds is unknown until it is checked below.
const page_files = import.meta.glob('/src/content/pages/*.md', {
	query: '?metadata',
	import: 'metadata',
	eager: true,
});

const post_files = import.meta.glob('/src/content/blog/*.md', {
	query: '?metadata',
	import: 'metadata',
	eager: true,
});

const page_documents = import.meta.glob<Component>(
	'/src/content/pages/*.md',
	{ import: 'default' },
);

const post_documents = import.meta.glob<Component>(
	'/src/content/blog/*.md',
	{ import: 'default' },
);

/** `how-it-works` from `/src/content/pages/how-it-works.md`. */
export const slug_of = (file: string) =>
	file.slice(file.lastIndexOf('/') + 1).replace(/\.md$/, '');

/** Bad frontmatter fails the build, naming the file and the field. */
function bad_frontmatter(
	file: string,
	issues: Parameters<typeof v.summarize>[0],
): never {
	throw new Error(`${file}: frontmatter ${v.summarize(issues)}`);
}

/**
 * The order pages are listed in: the header, the footer, llms.txt and
 * "read next". A page not named here comes after these, by title.
 */
export const page_order: readonly string[] = [
	'how-it-works',
	'security',
	'pricing',
	'status',
	'fit',
	'faq',
];

const position = (slug: string) => {
	const index = page_order.indexOf(slug);

	return index < 0 ? page_order.length : index;
};

/** A page's or a doc's frontmatter, checked, with its slug. */
export function read_page(
	[file, frontmatter]: [string, unknown],
	slug = slug_of(file),
): PageMeta {
	const result = v.safeParse(page_frontmatter, frontmatter);

	if (!result.success) bad_frontmatter(file, result.issues);

	return { ...result.output, slug };
}

/** Every page, in `page_order`. */
export const pages: readonly PageMeta[] = Object.entries(page_files)
	.map((entry) => read_page(entry))
	.sort(
		(a, b) =>
			position(a.slug) - position(b.slug) ||
			a.title.localeCompare(b.title),
	);

/** Every post, newest first. */
export const posts: readonly PostMeta[] = Object.entries(post_files)
	.map(([file, frontmatter]) => {
		const result = v.safeParse(post_frontmatter, frontmatter);

		if (!result.success) bad_frontmatter(file, result.issues);

		return { ...result.output, slug: slug_of(file) };
	})
	.sort((a, b) => b.published.localeCompare(a.published));

export const find_page = (slug: string) =>
	pages.find((page) => page.slug === slug);

export const find_post = (slug: string) =>
	posts.find((post) => post.slug === slug);

/** The page after this one in `page_order`, to read next. */
export function next_page(slug: string) {
	const index = pages.findIndex((page) => page.slug === slug);

	return index < 0 ? undefined : pages[index + 1];
}

/** The compiled page, to render as a component. */
export const load_page = (slug: string) =>
	page_documents[`/src/content/pages/${slug}.md`]?.();

/** The compiled post, to render as a component. */
export const load_post = (slug: string) =>
	post_documents[`/src/content/blog/${slug}.md`]?.();

/** `26 November 2026` from `2026-11-26`. */
export const long_date = (iso: string) =>
	new Intl.DateTimeFormat('en-GB', {
		day: 'numeric',
		month: 'long',
		year: 'numeric',
		timeZone: 'UTC',
	}).format(new Date(`${iso}T00:00:00Z`));

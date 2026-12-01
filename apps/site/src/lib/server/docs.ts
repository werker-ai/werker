/**
 * The docs (src/content/docs): for people using Werker, and in
 * `engineering/` for working on its code. Server only, so their text
 * is in no browser bundle but the search file's.
 */
import { read_page, type PageMeta } from '#lib/content.ts';
import { doc_groups } from '#lib/docs/groups.ts';
import { docs_linked_from } from '#lib/docs/links.ts';
import type { DocSection } from '#lib/docs/search.ts';
import type {
	DocEdge,
	DocGroup,
	DocHeading,
	DocLink,
} from '#lib/docs/types.ts';
import type { DocumentText } from 'mdsvex';

const metadata_files = import.meta.glob('/src/content/docs/**/*.md', {
	query: '?metadata',
	import: 'metadata',
	eager: true,
});

const text_files = import.meta.glob<DocumentText>(
	'/src/content/docs/**/*.md',
	{ query: '?text', import: 'default', eager: true },
);

const source_files = import.meta.glob<string>(
	'/src/content/docs/**/*.md',
	{ query: '?raw', import: 'default', eager: true },
);

const folder = '/src/content/docs/';

const file_of = (slug: string) => `${folder}${slug}.md`;

/** `engineering/ui` from `/src/content/docs/engineering/ui.md`. */
const doc_slug = (file: string) =>
	file.slice(folder.length, -'.md'.length);

/** A doc's markdown, frontmatter included, or undefined. */
export const doc_source = (slug: string) =>
	source_files[file_of(slug)];

/** The slug of every file there is, grouped or not. */
export const doc_slugs = Object.keys(source_files).map(doc_slug);

const doc_meta = new Map(
	Object.entries(metadata_files).map((entry) => {
		const doc = read_page(entry, doc_slug(entry[0]));

		return [doc.slug, doc];
	}),
);

export const find_doc = (slug: string) => doc_meta.get(slug);

/** Every doc, in the order of its group. */
export const docs: readonly PageMeta[] = doc_groups.flatMap(
	({ slugs }) => slugs.flatMap((slug) => find_doc(slug) ?? []),
);

const doc_link = ({ slug, title, aliases }: PageMeta): DocLink => ({
	slug,
	title,
	aliases,
});

/** The docs as the sidebar lists them. */
export const doc_menu: readonly DocGroup[] = doc_groups.map(
	({ title, slugs }) => ({
		title,
		docs: slugs.flatMap((slug) => {
			const doc = find_doc(slug);

			return doc ? [doc_link(doc)] : [];
		}),
	}),
);

const sections_of = (slug: string) =>
	text_files[file_of(slug)]?.sections ?? [];

/** The headings under a doc's title that "On this page" lists. */
export const doc_headings = (slug: string): DocHeading[] =>
	sections_of(slug).flatMap(({ id, heading, depth }) =>
		id && (depth === 2 || depth === 3)
			? [{ id, text: heading, depth }]
			: [],
	);

/** Every link from one doc to another, each pair once. */
export const doc_edges: readonly DocEdge[] = docs.flatMap(
	({ slug }) =>
		docs_linked_from(doc_source(slug) ?? '', slug).flatMap((target) =>
			target === slug ? [] : [{ source: slug, target }],
		),
);

/** The docs that link to one. */
export const linked_from = (slug: string): DocLink[] =>
	docs.flatMap((doc) =>
		doc_edges.some(
			(edge) => edge.source === doc.slug && edge.target === slug,
		)
			? [doc_link(doc)]
			: [],
	);

/** Every section of every doc, for searching. */
export const doc_sections: readonly DocSection[] = docs.flatMap(
	({ slug, title, aliases }) =>
		sections_of(slug).map((section) => ({
			slug,
			title,
			aliases,
			// A doc's own title is its start, not a place in it.
			id: section.depth > 1 ? (section.id ?? '') : '',
			heading: section.depth > 1 ? section.heading : '',
			text: section.text,
		})),
);

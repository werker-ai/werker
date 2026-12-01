/**
 * The repository's docs (`docs/*.md`), which are the only copy: the
 * site reads them when it is built. Server only, so their text is in
 * no browser bundle but the search file's.
 */
import { description_length, slug_of } from '#lib/content.ts';
import { docs_linked_from } from '#lib/docs/links.ts';
import type { DocSection } from '#lib/docs/search.ts';
import type {
	Doc,
	DocEdge,
	DocHeading,
	DocLink,
} from '#lib/docs/types.ts';
import type { DocumentText } from 'mdsvex';
import * as v from 'valibot';

const folder = '../../../../../docs';

const metadata_files = import.meta.glob('../../../../../docs/*.md', {
	query: '?metadata',
	import: 'metadata',
	eager: true,
});

const text_files = import.meta.glob<DocumentText>(
	'../../../../../docs/*.md',
	{ query: '?text', import: 'default', eager: true },
);

const source_files = import.meta.glob<string>(
	'../../../../../docs/*.md',
	{ query: '?raw', import: 'default', eager: true },
);

const frontmatter = v.object({
	title: v.pipe(v.string(), v.minLength(1)),
});

const file_of = (slug: string) => `${folder}/${slug}.md`;

/** Text cut at a word to the length a description may have. */
function shorten(text: string) {
	const line = text.replace(/\s+/g, ' ').trim();

	if (line.length <= description_length) return line;
	const cut = line.slice(0, description_length - 1);

	return `${cut.slice(0, cut.lastIndexOf(' '))}…`;
}

function first_paragraph(text: DocumentText | undefined) {
	const section = text?.sections.find((entry) => entry.text);

	return section?.text.split('\n\n')[0] ?? '';
}

const read_doc = ([file, metadata]: [string, unknown]): Doc => {
	const result = v.safeParse(frontmatter, metadata);

	if (!result.success)
		throw new Error(
			`${file}: frontmatter ${v.summarize(result.issues)}`,
		);

	return {
		slug: slug_of(file),
		title: result.output.title,
		description: shorten(first_paragraph(text_files[file])),
	};
};

/** A doc's markdown, frontmatter included, or undefined. */
export const doc_source = (slug: string) =>
	source_files[file_of(slug)];

// `docs/index.md` comes first, then the docs in the order it lists.
const listed = [
	'index',
	...docs_linked_from(doc_source('index') ?? ''),
];

const position = (slug: string) => {
	const index = listed.indexOf(slug);

	return index < 0 ? listed.length : index;
};

/** Every doc, in the order `docs/index.md` lists them. */
export const docs: readonly Doc[] = Object.entries(metadata_files)
	.map(read_doc)
	.sort(
		(a, b) =>
			position(a.slug) - position(b.slug) ||
			a.title.localeCompare(b.title),
	);

export const find_doc = (slug: string) =>
	docs.find((doc) => doc.slug === slug);

export const doc_links: readonly DocLink[] = docs.map(
	({ slug, title }) => ({ slug, title }),
);

/** The headings under a doc's title that "On this page" lists. */
export const doc_headings = (slug: string): DocHeading[] =>
	(text_files[file_of(slug)]?.sections ?? []).flatMap(
		({ id, heading, depth }) =>
			id && (depth === 2 || depth === 3)
				? [{ id, text: heading, depth }]
				: [],
	);

/** Every link from one doc to another, each pair once. */
export const doc_edges: readonly DocEdge[] = docs.flatMap(
	({ slug }) =>
		docs_linked_from(doc_source(slug) ?? '')
			.filter((target) => target !== slug)
			.map((target) => ({ source: slug, target })),
);

/** The docs that link to one. */
export const linked_from = (slug: string): DocLink[] =>
	doc_links.filter((doc) =>
		doc_edges.some(
			(edge) => edge.source === doc.slug && edge.target === slug,
		),
	);

/** Every section of every doc, for searching. */
export const doc_sections: readonly DocSection[] = docs.flatMap(
	({ slug, title }) =>
		(text_files[file_of(slug)]?.sections ?? []).map((section) => ({
			slug,
			title,
			// A doc's own title is its start, not a place in it.
			id: section.depth > 1 ? (section.id ?? '') : '',
			heading: section.depth > 1 ? section.heading : '',
			text: section.text,
		})),
);

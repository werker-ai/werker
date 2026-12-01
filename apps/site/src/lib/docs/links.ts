/**
 * Where the links in the docs (src/content/docs) lead on the site.
 * The docs link to each other as files, so they also work in the
 * repository.
 */
import { site } from '#lib/site.ts';

const content_folder = '/apps/site/src/content';
const repository_root = `${site.repository}/blob/main`;

/** The folder of the docs about the code, and the start of their slugs. */
const engineering = 'engineering/';

export const is_engineering = (slug: string) =>
	slug.startsWith(engineering);

/** A doc's file in the repository. */
export const doc_file = (slug: string) =>
	`${content_folder.slice(1)}/docs/${slug}.md`;

/** A doc's address. */
export const doc_path = (slug: string) => `/docs/${slug}`;

/** The results of a search, or the empty search page. */
export const search_href = (query: string) =>
	query.trim()
		? `/docs/search?q=${encodeURIComponent(query)}`
		: '/docs/search';

/** The parameter a doc is opened with to show what was searched for. */
export const find_parameter = 'find';

/** Where the docs start. */
export const first_doc_path = doc_path('getting-started');

/** The file a link in a doc is to, in the repository. */
function linked_file(url: string, from: string) {
	if (url.startsWith('#') || URL.canParse(url)) return undefined;

	return new URL(url, `${site.url}${content_folder}/docs/${from}.md`);
}

/** The slug of what is in a folder of the site's content. */
const content_slug = (file: URL, folder: 'docs' | 'pages') => {
	const root = `${content_folder}/${folder}/`;
	const { pathname } = file;

	return pathname.startsWith(root) && pathname.endsWith('.md')
		? pathname.slice(root.length, -'.md'.length)
		: undefined;
};

/** The doc a link in the doc `from` is to, or undefined. */
export function linked_doc(url: string, from: string) {
	const file = linked_file(url, from);

	return file && content_slug(file, 'docs');
}

/**
 * What a link written in the doc `from` becomes: another doc, a page
 * of the site, or the file on GitHub when it is elsewhere in the
 * repository. Undefined keeps the link as written: a heading or a URL.
 */
export function doc_href(url: string, from: string) {
	const file = linked_file(url, from);

	if (!file) return undefined;
	const doc = content_slug(file, 'docs');

	if (doc) return `${doc_path(doc)}${file.hash}`;
	const page = content_slug(file, 'pages');

	return page
		? `/${page}${file.hash}`
		: `${repository_root}${file.pathname}${file.hash}`;
}

const fence = /^ *(`{3,}|~{3,})[^\n]*\n[\s\S]*?^ *\1 *$/gm;

/** The docs a doc's markdown links to, each once, in order. */
export function docs_linked_from(source: string, from: string) {
	const targets = source
		.replace(fence, '')
		.matchAll(/\]\(([^)\s]+)\)/g)
		.map(([, url = '']) => linked_doc(url, from))
		.filter((slug) => slug !== undefined);

	return [...new Set(targets)];
}

/**
 * A doc's markdown with its links out of the docs made absolute, for
 * reading away from the repository. Links between docs stay relative:
 * each doc is served beside the others.
 */
export const with_absolute_links = (source: string, from: string) =>
	source.replace(/\]\(([^)\s]+)\)/g, (link: string, url: string) => {
		const href = linked_doc(url, from)
			? undefined
			: doc_href(url, from);

		return href ? `](${new URL(href, site.url).href})` : link;
	});

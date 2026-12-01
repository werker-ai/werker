/**
 * Where the links in the docs (src/content/docs) lead on the site.
 * The docs link to each other as files, so they also work in the
 * repository.
 */
import { site } from '#lib/site.ts';

const docs_folder = '/apps/site/src/content/docs/';
const repository_root = `${site.repository}/blob/main`;

/** A doc's address. */
export const doc_path = (slug: string) => `/docs/${slug}`;

/** Where the docs start. */
export const first_doc_path = doc_path('getting-started');

/** The doc a link in a doc is to, or undefined for anything else. */
export function linked_doc(url: string) {
	const [, slug] = /^(?:\.\/)?([\w-]+)\.md(?:#.*)?$/.exec(url) ?? [];

	return slug;
}

/** The page of the site a link in a doc is to, or undefined. */
const linked_page = (url: string) =>
	/^\.\.\/pages\/([\w-]+)\.md(#.*)?$/.exec(url);

/**
 * What a link written in a doc becomes: another doc, a page of the
 * site, or the file on GitHub when it is elsewhere in the repository.
 * Undefined keeps the link as written: a heading or a URL.
 */
export function doc_href(url: string) {
	if (url.startsWith('#') || URL.canParse(url)) return undefined;
	const page = linked_page(url);

	if (page) return `/${page[1]}${page[2] ?? ''}`;
	const slug = linked_doc(url);

	if (slug) return `${doc_path(slug)}${new URL(url, site.url).hash}`;

	return new URL(url, `${repository_root}${docs_folder}`).href;
}

const fence = /^ *(`{3,}|~{3,})[^\n]*\n[\s\S]*?^ *\1 *$/gm;

/** The docs a doc's markdown links to, each once, in order. */
export function docs_linked_from(source: string) {
	const targets = source
		.replace(fence, '')
		.matchAll(/\]\(([^)\s]+)\)/g)
		.map(([, url = '']) => linked_doc(url))
		.filter((slug) => slug !== undefined);

	return [...new Set(targets)];
}

/**
 * A doc's markdown with its links out of the docs made absolute, for
 * reading away from the repository. Links between docs stay relative:
 * each doc is served beside the others.
 */
export const with_absolute_links = (source: string) =>
	source.replace(/\]\(([^)\s]+)\)/g, (link: string, url: string) => {
		const href = linked_doc(url) ? undefined : doc_href(url);

		return href ? `](${new URL(href, site.url).href})` : link;
	});

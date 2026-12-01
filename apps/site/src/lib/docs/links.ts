/**
 * Where the links in `docs/` lead on the site. The docs link to each
 * other as files, so they also work in the repository.
 */
import { site } from '#lib/site.ts';

const docs_folder = '/docs/';
const repository_root = `${site.repository}/blob/main`;

/** A doc's address. `docs/index.md` is the section's first page. */
export const doc_path = (slug: string) =>
	slug === 'index' ? '/docs' : `/docs/${slug}`;

/** The doc a link in `docs/` is to, or undefined for anything else. */
export function linked_doc(url: string) {
	const [, slug] = /^(?:\.\/)?([\w-]+)\.md(?:#.*)?$/.exec(url) ?? [];

	return slug;
}

/**
 * What a link written in `docs/` becomes: another doc's page, or the
 * file on GitHub when it is elsewhere in the repository. Undefined
 * keeps the link as written.
 */
export function doc_href(url: string) {
	if (url.startsWith('#') || URL.canParse(url)) return undefined;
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
 * A doc's markdown with its links out of `docs/` made absolute, for
 * reading away from the repository. Links between docs stay relative:
 * each doc is served beside the others.
 */
export const with_absolute_links = (source: string) =>
	source.replace(/\]\(([^)\s]+)\)/g, (link: string, url: string) => {
		const href = linked_doc(url) ? undefined : doc_href(url);

		return href ? `](${href})` : link;
	});

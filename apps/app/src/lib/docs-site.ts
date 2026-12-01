/** Werker's docs, on its public site. */
const docs_site = 'https://werker.cloud/docs';

export const docs_start = `${docs_site}/getting-started`;

const doc_file = /^apps\/site\/src\/content\/docs\/(.+)\.md$/;

/** Where a doc, by its path in the repository, is read; else undefined. */
export function doc_url(path: string) {
	const [, slug] = doc_file.exec(path) ?? [];

	return slug && `${docs_site}/${slug}`;
}

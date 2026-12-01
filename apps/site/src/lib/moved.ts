import { first_doc_path } from './docs/links.ts';

/** Pages that moved, so links to their old addresses still work. */
const moved = new Map([
	['/docs', first_doc_path],
	['/self-hosting', '/docs/self-hosting'],
	['/connections', '/docs/connections'],
	['/observability', '/docs/costs-and-traces'],
	['/architecture', '/docs/how-its-built'],
	[
		'/docs/engineering/tenancy-and-access',
		'/docs/engineering/workspaces-and-access',
	],
]);

/** Where a moved page, or its markdown, is now; undefined if not moved. */
export function moved_to(pathname: string) {
	const [, path = '', markdown = ''] =
		/^(.+?)(\.md)?\/?$/.exec(pathname) ?? [];

	const now = moved.get(path);

	return now && `${now}${markdown}`;
}

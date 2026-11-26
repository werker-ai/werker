import { pages } from '#lib/content.ts';
import {
	markdown_headers,
	page_markdown,
} from '#lib/server/markdown.ts';
import { error } from '@sveltejs/kit';
import type { EntryGenerator, RequestHandler } from './$types';

export const prerender = true;

export const entries: EntryGenerator = () =>
	pages.map((page) => ({ slug: page.slug }));

/** A page as markdown, for a reader that is a program. */
const get_page: RequestHandler = ({ params }) => {
	const markdown = page_markdown(params.slug);

	if (markdown === undefined) error(404);

	return new Response(markdown, { headers: markdown_headers });
};

export { get_page as GET };

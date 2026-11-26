import { posts } from '#lib/content.ts';
import {
	markdown_headers,
	post_markdown,
} from '#lib/server/markdown.ts';
import { error } from '@sveltejs/kit';
import type { EntryGenerator, RequestHandler } from './$types';

export const prerender = true;

export const entries: EntryGenerator = () =>
	posts.map((post) => ({ slug: post.slug }));

/** A post as markdown, for a reader that is a program. */
const get_post: RequestHandler = ({ params }) => {
	const markdown = post_markdown(params.slug);

	if (markdown === undefined) error(404);

	return new Response(markdown, { headers: markdown_headers });
};

export { get_post as GET };

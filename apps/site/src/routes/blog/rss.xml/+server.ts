import { blog_feed } from '#lib/server/machine-files.ts';
import type { RequestHandler } from './$types';

export const prerender = true;

const get_feed: RequestHandler = () =>
	new Response(blog_feed(), {
		headers: { 'content-type': 'application/rss+xml; charset=utf-8' },
	});

export { get_feed as GET };

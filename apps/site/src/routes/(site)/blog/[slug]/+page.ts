import { find_post, load_post, posts } from '#lib/content.ts';
import { error } from '@sveltejs/kit';
import type { EntryGenerator, PageLoad } from './$types';

export const entries: EntryGenerator = () =>
	posts.map((post) => ({ slug: post.slug }));

export const load: PageLoad = async ({ params }) => {
	const meta = find_post(params.slug);
	const document = await load_post(params.slug);

	if (!meta || !document) error(404);

	return { meta, document };
};

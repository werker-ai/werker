import {
	find_page,
	load_page,
	next_page,
	pages,
} from '#lib/content.ts';
import { error } from '@sveltejs/kit';
import type { EntryGenerator, PageLoad } from './$types';

export const entries: EntryGenerator = () =>
	pages.map((page) => ({ slug: page.slug }));

export const load: PageLoad = async ({ params, data }) => {
	const meta = find_page(params.slug);
	const document = await load_page(params.slug);

	if (!meta || !document) error(404);

	return { ...data, meta, document, next: next_page(params.slug) };
};

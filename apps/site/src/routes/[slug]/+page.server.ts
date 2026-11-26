import { find_page } from '#lib/content.ts';
import { faq_entries } from '#lib/server/faq.ts';
import { page_source } from '#lib/server/markdown.ts';
import { error } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ params }) => {
	if (!find_page(params.slug)) error(404);

	// The questions page also describes itself as questions and answers.
	return {
		faq:
			params.slug === 'faq'
				? faq_entries(page_source(params.slug) ?? '')
				: [],
	};
};

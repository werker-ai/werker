import {
	doc_headings,
	docs,
	find_doc,
	linked_from,
} from '#lib/server/docs.ts';
import { error } from '@sveltejs/kit';
import type { EntryGenerator, PageServerLoad } from './$types';

export const entries: EntryGenerator = () =>
	docs.map(({ slug }) => ({ slug: slug === 'index' ? '' : slug }));

export const load: PageServerLoad = ({ params }) => {
	const doc = find_doc(params.slug ?? 'index');

	// The index has one address, without its name.
	if (!doc || params.slug === 'index') error(404);

	return {
		doc,
		headings: doc_headings(doc.slug),
		linked_from: linked_from(doc.slug),
	};
};

import { error } from '@sveltejs/kit';
import type { Component } from 'svelte';
import type { PageLoad } from './$types';

const documents = import.meta.glob<Component>(
	'/src/content/docs/**/*.md',
	{ import: 'default' },
);

export const load: PageLoad = async ({ data }) => {
	const document =
		await documents[`/src/content/docs/${data.doc.slug}.md`]?.();

	if (!document) error(404);

	return { ...data, document };
};

import { doc_sections } from '#lib/server/docs.ts';
import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';

export const prerender = true;

/** Every section of the docs, which the palette searches. */
const get_sections: RequestHandler = () => json(doc_sections);

export { get_sections as GET };

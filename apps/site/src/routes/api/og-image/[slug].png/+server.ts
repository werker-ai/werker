import { card_for_slug, cards } from '#lib/og/cards.ts';
import { render_card } from '#lib/server/og/render.ts';
import { error } from '@sveltejs/kit';
import type { EntryGenerator, RequestHandler } from './$types';

// Each card is drawn once, when the site is built, and served as a file.
export const prerender = true;

export const entries: EntryGenerator = () =>
	cards.map((card) => ({ slug: card.slug }));

/** The share card of a page or post, as a PNG. */
const get_card: RequestHandler = async ({ params }) => {
	const card = card_for_slug(params.slug);

	if (!card) error(404);

	return new Response(await render_card(card), {
		headers: { 'content-type': 'image/png' },
	});
};

export { get_card as GET };

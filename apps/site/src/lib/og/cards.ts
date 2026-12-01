/**
 * The share cards: the image a link to a page shows when it is posted
 * somewhere. There is one per page and post, drawn from its title and
 * description (src/lib/server/og/render.ts), so no image is made by
 * hand.
 */
import { pages, posts } from '#lib/content.ts';
import type { Doc } from '#lib/docs/types.ts';
import { blog_copy, chrome_copy, product } from '#lib/messaging.ts';

export const card_width = 1200;
export const card_height = 630;

export type Card = {
	/** The file name: `/api/og-image/<slug>.png`. */
	readonly slug: string;
	readonly title: string;
	readonly description: string;
	/** The small line above the title. */
	readonly category: string;
};

/** The card for `/`, and for any address with no card of its own. */
export const site_card: Card = {
	slug: 'site',
	title: product.tagline,
	description: product.description,
	category: chrome_copy.card.site,
};

const blog_card: Card = {
	slug: 'blog',
	title: blog_copy.title,
	description: blog_copy.description,
	category: product.name,
};

/** A post's card is named after it, with `blog-` in front. */
const post_card_slug = (slug: string) => `blog-${slug}`;

/** A doc's card is drawn from what the server read of it. */
export const doc_card = (doc: Doc): Card => ({
	slug: `docs-${doc.slug}`,
	title: doc.title,
	description: doc.description,
	category: chrome_copy.card.docs,
});

export const cards: readonly Card[] = [
	site_card,
	blog_card,
	...pages.map((page) => ({
		slug: page.slug,
		title: page.title,
		description: page.description,
		category: chrome_copy.card.page,
	})),
	...posts.map((post) => ({
		slug: post_card_slug(post.slug),
		title: post.title,
		description: post.description,
		category: chrome_copy.card.blog,
	})),
];

const card_for_slug = (slug: string) =>
	cards.find((card) => card.slug === slug);

/** The card for the page at a path; the site's when it has none. */
export function card_for_path(pathname: string) {
	const [first, second] = pathname.split('/').filter(Boolean);

	if (first === 'blog' && second)
		return card_for_slug(post_card_slug(second)) ?? site_card;

	return (first && card_for_slug(first)) || site_card;
}

/** Where a card's image is served. */
export const card_path = (card: Card) =>
	`/api/og-image/${card.slug}.png`;

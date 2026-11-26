import {
	card_for_path,
	card_height,
	card_width,
	cards,
	site_card,
} from '#lib/og/cards.ts';
import { describe, expect, it } from 'vitest';
import { clamp_lines, render_card, wrap_text } from './render.ts';

const png_signature = [137, 80, 78, 71, 13, 10, 26, 10];

describe('render_card', () => {
	it('draws every card as a PNG of the share-card size', async () => {
		// Asked for together, as a build does: Resvg must start once.
		const images = await Promise.all(cards.map(render_card));

		expect(images.length).toBeGreaterThan(2);

		for (const image of images) {
			const png = Buffer.from(image);

			expect([...png.subarray(0, 8)]).toEqual(png_signature);
			expect(png.readUInt32BE(16)).toBe(card_width);
			expect(png.readUInt32BE(20)).toBe(card_height);
		}
	});
});

describe('wrap_text', () => {
	it('breaks a long title into lines and keeps a short one whole', () => {
		const style = { size: 72, weight: 700 };

		expect(wrap_text('Describe the work.', style)).toEqual([
			'Describe the work.',
		]);
		expect(
			wrap_text(
				'Status: what is built and what is not built yet in Werker',
				style,
			).length,
		).toBeGreaterThan(1);
	});
});

describe('clamp_lines', () => {
	it('ends the last kept line with an ellipsis when lines were cut', () => {
		expect(clamp_lines(['one', 'two,', 'three'], 2)).toEqual([
			'one',
			'two…',
		]);
		expect(clamp_lines(['one', 'two'], 2)).toEqual(['one', 'two']);
	});
});

describe('card_for_path', () => {
	it('finds the card of a page, a post and the blog', () => {
		expect(card_for_path('/').slug).toBe('site');
		expect(card_for_path('/pricing').slug).toBe('pricing');
		expect(card_for_path('/blog').slug).toBe('blog');
		expect(
			card_for_path('/blog/what-werker-is-and-where-it-stands').slug,
		).toBe('blog-what-werker-is-and-where-it-stands');
	});

	it('falls back to the site card', () => {
		expect(card_for_path('/no-such-page')).toBe(site_card);
		expect(card_for_path('/blog/no-such-post')).toBe(site_card);
	});
});

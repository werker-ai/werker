import {
	saved_offer_request,
	saved_offers,
	saved_offers_text,
} from '@werkerai/rules';
import { expect, test } from 'vitest';

const item = (name: string) => ({
	kind: 'workflow' as const,
	id: `id-${name}`,
	name,
	does: `Does ${name}.`,
});

test('asks one yes/no question with the request and the item only', () => {
	expect(
		saved_offer_request('Write a haiku about bees.', item('Haiku')),
	).toMatchObject({
		state: {
			request: 'Write a haiku about bees.',
			saved: { kind: 'workflow', name: 'Haiku', does: 'Does Haiku.' },
		},
		questions: { fits: { type: 'bool' } },
	});
});

test('offers only clear yeses, best first, at most three', () => {
	const items = ['a', 'b', 'c', 'd', 'e', 'f'].map(item);

	expect(
		saved_offers(items, [0.71, 0.69, null, 0.95, 0.8, 0.9]).map(
			(offer) => [offer.name, offer.probability],
		),
	).toEqual([
		['d', 0.95],
		['f', 0.9],
		['e', 0.8],
	]);
	expect(saved_offers(items, [0.5, 0.2, null])).toEqual([]);
});

test('says what it offers', () => {
	expect(
		saved_offers_text(saved_offers([item('Haiku')], [0.9])),
	).toBe(
		'Saved work may already do this: Haiku (workflow). Run one, or make something new.',
	);
});

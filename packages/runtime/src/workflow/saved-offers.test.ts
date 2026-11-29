import type { ConversationId } from '@earendil-works/pi-durable';
import { expect, test, vi } from 'vitest';
import { offer_request } from './saved-offers.ts';

const following = {
	saved_offers: vi.fn(async () => []),
	shaped: { mode: 'shape' as const },
	starter: undefined,
};

const input = { description: ' Write a honeybee haiku. ' };

// SAFETY: a conversation ID is an opaque string the check only tests for.
const conversation = 7 as ConversationId;

test('looks for saved work while a person follows a new creation', () => {
	expect(offer_request(following, input, undefined)).toBe(
		'Write a honeybee haiku.',
	);
});

test('does not look once creation has stopped, started or is unshaped', () => {
	expect([
		offer_request(
			{ ...following, shaped: { mode: 'start' } },
			input,
			undefined,
		),
		offer_request(
			{
				...following,
				shaped: { mode: 'shape', shaping: { kind: null, rounds: 0 } },
			},
			input,
			undefined,
		),
		offer_request(
			following,
			{ ...input, asked: { needs: 'x', answer: 'y' } },
			undefined,
		),
		offer_request(following, input, conversation),
		offer_request(
			{ ...following, saved_offers: undefined },
			input,
			undefined,
		),
		offer_request(following, { description: ' ' }, undefined),
	]).toEqual([null, null, null, null, null, null]);
});

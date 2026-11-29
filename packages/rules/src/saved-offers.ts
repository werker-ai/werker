import type { SavedOffer } from '@werkerai/domain';
import { clip_ends } from './score-evidence.ts';
import { settled_answer } from './settled.ts';

/**
 * How many saved items are scored against a request, how many are
 * offered at most, and the longest text each sends.
 */
export const saved_offer_limits = {
	items: 40,
	offers: 3,
	request: 2000,
	does: 600,
} as const;

/** A saved item as it is scored and offered. */
type Item = Omit<SavedOffer, 'probability'>;

/**
 * The question asked of classify@1 about one saved item before
 * creation makes something new. Lean state: the request, and the
 * item's kind, name and what it does; never its instructions. One
 * judgment; code decides with `saved_offers`.
 */
export function saved_offer_request(request: string, item: Item) {
	return {
		state: {
			request: clip_ends(request, saved_offer_limits.request),
			saved: {
				kind: item.kind,
				name: item.name,
				does: clip_ends(item.does, saved_offer_limits.does),
			},
		},
		questions: {
			fits: {
				type: 'bool',
				instructions:
					'Would running `saved` as it is do what `request` asks?',
				criteria: {
					true: 'It does the same work for the same purpose; at most small details differ.',
					false:
						'It does different work, only part of what is asked, or the same kind of work on something else.',
				},
			},
		},
	} as const;
}

/**
 * The saved items to offer: only a clear yes (0.7 and above), best
 * first, at most `saved_offer_limits.offers`. An item with no answer
 * or an unsettled one is never offered, so creation goes on as before.
 */
export function saved_offers(
	items: readonly Item[],
	probabilities: readonly (number | null)[],
): SavedOffer[] {
	return items
		.flatMap((item, index) => {
			const probability = probabilities[index] ?? null;

			return probability !== null &&
				settled_answer(probability) === 'yes'
				? [{ ...item, probability }]
				: [];
		})
		.toSorted((a, b) => b.probability - a.probability)
		.slice(0, saved_offer_limits.offers);
}

/** What the run waits for while it offers saved work, for its log. */
export function saved_offers_text(offers: readonly SavedOffer[]) {
	return `Saved work may already do this: ${offers
		.map((offer) => `${offer.name} (${offer.kind})`)
		.join(', ')}. Run one, or make something new.`;
}

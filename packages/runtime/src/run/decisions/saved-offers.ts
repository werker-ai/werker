import { list_saved_items, type SavedItem } from '@werkerai/db';
import {
	saved_offer_limits,
	saved_offer_request,
	saved_offers,
} from '@werkerai/rules';
import {
	ask_each,
	no_spend,
	type Spent,
} from '../../classifier/ask-each.ts';
import {
	save_classifier_usage,
	workspace_classifier,
} from '../../classifier/classifier.ts';
import type { SavedOfferer } from '../../workflow/types.ts';
import { log } from '../events.ts';
import type { RunScope } from '../scope.ts';

/** How long scoring the saved work may take before creation goes on. */
export const saved_offers_timeout_ms = 20_000;

/** A request's score against each saved item, and what it cost. */
type SavedScores = {
	items: SavedItem[];
	probabilities: (number | null)[];
	spent: Spent;
};

/**
 * Asks classify@1 whether each of the workspace's saved items does what
 * `request` asks, one yes/no per item, `classify_rows_limits.at_once`
 * at a time, within `timeout_ms`. An item whose call fails or answers
 * nothing usable has no probability. `spent` is updated as calls
 * return, so a caller can save it even when the time runs out.
 */
export async function score_saved_work(
	{
		db,
		master_key,
		workspace_id,
	}: Pick<RunScope, 'db' | 'master_key' | 'workspace_id'>,
	request: string,
	spent: SavedScores['spent'],
	timeout_ms = saved_offers_timeout_ms,
	created_before: string | null = null,
): Promise<SavedScores> {
	const items = await list_saved_items(
		db,
		workspace_id,
		saved_offer_limits.items,
		created_before,
	);

	const scores: SavedScores = {
		items,
		probabilities: items.map(() => null),
		spent,
	};

	if (!items.length) return scores;

	const source = await workspace_classifier(
		db,
		master_key,
		workspace_id,
	);

	if (!('call' in source)) return scores;

	scores.probabilities = await ask_each(
		source.call,
		items.map((item) => saved_offer_request(request, item)),
		'fits',
		{ spent, timeout_ms, text_limit: saved_offer_limits.request },
	);

	return scores;
}

/**
 * The saved work to offer for a request (`saved_offers` over
 * `score_saved_work`), with the calls' tokens and cost added to the
 * run's usage. Never throws: no classifier, nothing saved, a failure
 * or the time limit offers nothing, and creation goes on as before.
 */
export function saved_offerer(
	scope: Pick<
		RunScope,
		'db' | 'master_key' | 'workspace_id' | 'run_id'
	>,
	timeout_ms = saved_offers_timeout_ms,
): SavedOfferer {
	const { db, workspace_id, run_id } = scope;

	return async (request) => {
		const spent = no_spend();

		try {
			const { items, probabilities } = await score_saved_work(
				scope,
				request,
				spent,
				timeout_ms,
			);

			return saved_offers(items, probabilities);
		} catch (cause) {
			log(run_id, `saved work check failed: ${String(cause)}`);

			return [];
		} finally {
			if (spent.model)
				await save_classifier_usage(
					db,
					workspace_id,
					run_id,
					spent,
				).catch(() => {});
		}
	};
}

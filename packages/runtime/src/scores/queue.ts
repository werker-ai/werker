import {
	insert_run_scores,
	list_applicable_scores,
	type Db,
} from '@werkerai/db';
import { score_sampled } from '@werkerai/rules';

/** What putting a finished run up for scoring reads and writes. */
export type ScoreQueue = {
	/** The enabled definitions the run is in the scope of. */
	applicable: () => Promise<
		readonly { id: string; sample_percent: number }[]
	>;
	/** Queues the run for these definitions; returns how many were new. */
	insert: (definition_ids: readonly string[]) => Promise<number>;
};

/**
 * Puts a finished run up for scoring by each definition that applies
 * and whose sample takes it. The sample depends only on the run and
 * the definition, and a run is queued once per definition, so calling
 * this again for a retried or re-claimed run changes nothing.
 */
export async function queue_run_scores(
	run_id: string,
	queue: ScoreQueue,
) {
	const sampled = (await queue.applicable())
		.filter((definition) =>
			score_sampled(run_id, definition.id, definition.sample_percent),
		)
		.map((definition) => definition.id);

	return sampled.length ? queue.insert(sampled) : 0;
}

/**
 * Called once a run's result is committed. Scoring is worth having but
 * never worth failing a run over: a failure here is logged and the run
 * stays finished ("score the last N runs" can pick it up later).
 */
export async function queue_scores_after_run(
	db: Db,
	workspace_id: string,
	run_id: string,
) {
	try {
		await queue_run_scores(run_id, {
			applicable: () =>
				list_applicable_scores(db, workspace_id, run_id),
			insert: (ids) =>
				insert_run_scores(db, workspace_id, run_id, ids),
		});
	} catch (cause) {
		console.error(
			`run ${run_id}: scores were not queued: ${cause instanceof Error ? cause.message : String(cause)}`,
		);
	}
}

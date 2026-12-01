import {
	claim_next_run_score,
	run_scores_queued_channel,
	type Db,
} from '@werkerai/db';
import { workspace_judge } from './judge.ts';
import { score_claimed, score_store } from './score.ts';

/** A worker's hold on a score while it asks the judge. */
const score_lease = '5 minutes';

/** In case a notification is missed, or a lease ran out. */
const fallback_poll_ms = 60_000;

/**
 * Scores queued runs, one at a time, apart from the runs this worker
 * executes: woken when scores are queued, and by a slow poll. A
 * failure is logged and tried at the next wake. Returns how to stop.
 */
export async function start_scoring(db: Db, master_key: Buffer) {
	let busy = false;
	let again = false;

	const drain = async () => {
		if (busy) {
			again = true;

			return;
		}

		busy = true;

		try {
			do {
				again = false;

				for (;;) {
					const claimed = await claim_next_run_score(db, score_lease);

					if (!claimed) break;

					await score_claimed(score_store(db, claimed), () =>
						workspace_judge(
							db,
							master_key,
							claimed.score_workspace_id,
						),
					);
				}
			} while (again);
		} catch (cause) {
			console.error(
				`scoring failed: ${cause instanceof Error ? cause.message : String(cause)}`,
			);
		} finally {
			busy = false;
		}
	};

	const unlisten = await db.listen(
		run_scores_queued_channel,
		() => void drain(),
	);

	const poll = setInterval(() => void drain(), fallback_poll_ms);
	void drain();

	return () => {
		unlisten();
		clearInterval(poll);
	};
}

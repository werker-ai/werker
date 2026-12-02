import {
	answer_run,
	cancel_run,
	get_run,
	save_run_outcome,
} from '@werkerai/db';
import type { Database } from '../database.ts';
import { is_id } from '../ids.ts';
import { queue_run } from './runs.ts';

/** What creation is told when the person makes something new. */
const make_new =
	'None of the saved work offered fits: make something new.';

/** The run, while it waits at saved work it offered; else undefined. */
async function offering(
	db: Database,
	workspace_id: string,
	run_id: string,
) {
	if (!is_id(run_id)) return undefined;

	const run = await get_run(db, workspace_id, run_id);

	return run?.status === 'needs_input' && run.offers?.length
		? run
		: undefined;
}

/**
 * Runs the saved workflow or agent a creation offered, on the
 * creation's model, and stops the creation as handed on: nothing new
 * is made.
 * Returns the new run's ID; false when the run is not offering it.
 */
export async function run_offer(
	db: Database,
	workspace_id: string,
	run_id: string,
	offer_id: string,
) {
	const run = await offering(db, workspace_id, run_id);
	const offer = run?.offers?.find((each) => each.id === offer_id);

	if (!run || !offer) return false;

	const queued = await queue_run(db, workspace_id, {
		model_id: run.model_id,
		...(offer.kind === 'workflow'
			? { workflow_id: offer.id }
			: { agent_id: offer.id }),
	});

	// Handed on to the saved work, not stuck waiting.
	if (await cancel_run(db, workspace_id, run_id))
		await save_run_outcome(db, workspace_id, run_id, 'delegated');

	return queued;
}

/**
 * The person wants something new, not the saved work offered:
 * creation continues as it would have, and does not offer again.
 * False when the run is not offering saved work.
 */
export async function decline_offers(
	db: Database,
	workspace_id: string,
	run_id: string,
	resumes: number,
) {
	if (!(await offering(db, workspace_id, run_id))) return false;

	return answer_run(db, workspace_id, run_id, make_new, resumes);
}

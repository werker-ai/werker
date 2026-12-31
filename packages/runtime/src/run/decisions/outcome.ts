import { copyJson } from '@earendil-works/chord/json';
import {
	list_unlabelled_runs,
	read_outcome_source,
	read_turn_request,
	save_run_outcome,
	type Db,
	type OutcomeSource,
} from '@werkerai/db';
import type { RunOutcomeLabel } from '@werkerai/domain';
import {
	outcome_by_code,
	outcome_from_answers,
	outcome_label_timeout_ms,
	outcome_request,
	score_evidence,
} from '@werkerai/rules';
import * as v from 'valibot';
import {
	save_classifier_usage,
	workspace_classifier,
} from '../../classifier/classifier.ts';
import { redact_value } from '../../redact.ts';
import { within } from '../../classifier/within.ts';
import { log } from '../events.ts';

/** How long labelling one run may take before it is left unlabelled. */
export const outcome_timeout_ms = outcome_label_timeout_ms;

/** Longest text the classifier is sent. */
const outcome_text = 4000;

/** classify@1's answers to `outcome_request`. */
const outcome_answers = v.object({
	answered: v.object({ probability: v.number() }),
	blocked: v.object({ probability: v.number() }),
});

/**
 * Labels what a stopped run came to and stores it. Code settles failed,
 * waiting and quiet runs; the workspace's classify@1 judges the rest from
 * the request and the result. Without a classifier, or when it fails,
 * times out or is unsettled, the run is left unlabelled. Never throws:
 * a label is never worth failing or holding up a run.
 */
export async function label_outcome(
	db: Db,
	master_key: Buffer,
	workspace_id: string,
	run_id: string,
	timeout_ms = outcome_timeout_ms,
): Promise<RunOutcomeLabel | null> {
	try {
		const source = await read_outcome_source(
			db,
			workspace_id,
			run_id,
		);

		if (!source) return null;

		const outcome =
			outcome_by_code(source) ??
			(source.status === 'done'
				? await judged(
						db,
						master_key,
						{ workspace_id, run_id, source },
						timeout_ms,
					)
				: null);

		if (outcome)
			await save_run_outcome(db, workspace_id, run_id, outcome);

		return outcome;
	} catch (cause) {
		log(run_id, `outcome label failed: ${String(cause)}`);

		return null;
	}
}

/** The classifier's label for a done run code could not settle. */
async function judged(
	db: Db,
	master_key: Buffer,
	run: {
		workspace_id: string;
		run_id: string;
		source: OutcomeSource;
	},
	timeout_ms: number,
) {
	const { workspace_id, run_id, source } = run;

	const classifier = await workspace_classifier(
		db,
		master_key,
		workspace_id,
	);

	if (!('call' in classifier)) return null;

	// Lean evidence: the request (a room turn's `turn`) and the result.
	const evidence = score_evidence({
		run: {
			instructions: source.instructions,
			status: 'done',
			result: source.result,
			error: source.error,
		},
		step_tasks: [],
		step_results: [],
		spans: [],
		turn: await read_turn_request(db, workspace_id, run_id),
		include_trace: false,
	});

	const answer = await within(
		classifier.call(
			copyJson(
				redact_value(
					outcome_request({
						request: evidence.turn ?? evidence.task,
						result: evidence.result,
						error: evidence.error,
					}),
					outcome_text,
				),
			),
		),
		timeout_ms,
	);

	await save_classifier_usage(db, workspace_id, run_id, answer);

	const answers = v.safeParse(outcome_answers, answer.answers);

	if (!answers.success) return null;

	return outcome_from_answers(source, {
		answered: answers.output.answered.probability,
		blocked: answers.output.blocked.probability,
	});
}

/**
 * Labels a workspace's stopped runs that have no outcome yet, newest
 * first, one at a time: the backfill for runs that stopped before
 * outcomes were labelled. Returns how many got each label, `null` for
 * those left unlabelled.
 */
export async function label_unlabelled_runs(
	db: Db,
	master_key: Buffer,
	workspace_id: string,
	limit: number,
) {
	const counts = new Map<RunOutcomeLabel | null, number>();

	for (const run_id of await list_unlabelled_runs(
		db,
		workspace_id,
		limit,
	)) {
		const outcome = await label_outcome(
			db,
			master_key,
			workspace_id,
			run_id,
		);

		counts.set(outcome, (counts.get(outcome) ?? 0) + 1);
	}

	return counts;
}

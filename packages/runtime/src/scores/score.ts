import {
	list_run_spans,
	list_step_results,
	read_score_job,
	read_turn_request,
	save_run_score,
	type ClaimedScore,
	type Db,
	type ScoreJob,
} from '@werkerai/db';
import type {
	RunSpan,
	ScoreTurn,
	ScoreVerdict,
	StepResult,
} from '@werkerai/domain';
import { score_by_code, score_evidence } from '@werkerai/rules';
import { redact_text } from '../redact.ts';
import type { JudgeSource } from './judge.ts';

/** How long one judge call may take before the score is given up. */
export const judge_timeout_ms = 90_000;

/** What scoring one claimed score reads and writes. */
export type ScoreStore = {
	/** The job while it is still queued; undefined once it is not. */
	job: () => Promise<ScoreJob | undefined>;
	step_results: () => Promise<
		readonly Pick<
			StepResult,
			| 'position'
			| 'resume'
			| 'name'
			| 'status'
			| 'summary'
			| 'reason'
			| 'account'
		>[]
	>;
	spans: () => Promise<readonly RunSpan[]>;
	/** What a room turn was asked; null for any other run. */
	turn: () => Promise<ScoreTurn | null>;
	/** Stores the verdict; false when another worker stored one first. */
	save: (question: string, verdict: ScoreVerdict) => Promise<boolean>;
};

/** The store of one claimed score, in its tenant. */
export function score_store(
	db: Db,
	{
		score_run_id: run_id,
		score_definition_id: definition_id,
		score_tenant_id: tenant_id,
	}: ClaimedScore,
): ScoreStore {
	return {
		job: () => read_score_job(db, tenant_id, run_id, definition_id),
		step_results: () => list_step_results(db, tenant_id, run_id),
		spans: () => list_run_spans(db, tenant_id, run_id),
		turn: () => read_turn_request(db, tenant_id, run_id),
		save: (question, verdict) =>
			save_run_score(
				db,
				tenant_id,
				{ run_id, definition_id, question },
				verdict,
			),
	};
}

const not_scored = (reason: string): ScoreVerdict => ({
	status: 'not_scored',
	reason,
	judge: null,
	input_tokens: null,
	output_tokens: null,
	cost_usd: null,
});

/** The promise, or a rejection once `ms` have passed. */
function within<T>(work: Promise<T>, ms: number) {
	let timer: ReturnType<typeof setTimeout> | undefined;

	const late = new Promise<never>((_, reject) => {
		timer = setTimeout(
			() => reject(new Error(`no answer in ${ms / 1000} s`)),
			ms,
		);
	});

	return Promise.race([work, late]).finally(() =>
		clearTimeout(timer),
	);
}

/**
 * The verdict on a job: the judge's, or `not_scored` with why. Never
 * throws for a missing or failing judge.
 */
async function verdict_for(
	job: ScoreJob,
	store: ScoreStore,
	judge_source: () => Promise<JudgeSource>,
	timeout_ms: number,
) {
	if (job.status !== 'done' && job.status !== 'failed')
		return not_scored('Not scored: the run is no longer finished.');

	const by_code = score_by_code(job);

	if (by_code)
		return {
			...by_code,
			judge: 'the run status',
			input_tokens: null,
			output_tokens: null,
			cost_usd: null,
		} satisfies ScoreVerdict;

	try {
		const source = await judge_source();

		if ('unavailable' in source)
			return not_scored(source.unavailable);

		const evidence = score_evidence({
			run: {
				instructions: job.instructions,
				status: job.status,
				result: job.result,
				error: job.error,
			},
			step_tasks: job.steps.map((step) => ({
				name: step.name ?? '',
				instructions: step.instructions ?? '',
			})),
			step_results: await store.step_results(),
			spans: await store.spans(),
			turn: await store.turn(),
			include_trace: job.include_trace,
		});

		return await within(
			source.judge(job.question, evidence),
			timeout_ms,
		);
	} catch (cause) {
		const message =
			cause instanceof Error ? cause.message : String(cause);

		return not_scored(
			`Not scored: the judge failed (${redact_text(message).slice(0, 300)}).`,
		);
	}
}

/**
 * Scores one claimed score: builds the evidence from what is stored
 * about the run, asks the tenant's judge and stores the verdict. A
 * score that is no longer queued (another worker stored its verdict)
 * is left alone and the judge is not asked. Returns the verdict it
 * stored, else null.
 */
export async function score_claimed(
	store: ScoreStore,
	judge_source: () => Promise<JudgeSource>,
	timeout_ms = judge_timeout_ms,
) {
	const job = await store.job();

	if (!job) return null;

	const verdict = await verdict_for(
		job,
		store,
		judge_source,
		timeout_ms,
	);

	return (await store.save(job.question, verdict)) ? verdict : null;
}

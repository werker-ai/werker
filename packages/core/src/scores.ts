import {
	queue_score_backfill as db_queue_score_backfill,
	list_run_scores,
	list_score_definitions,
	read_score_overview,
	save_score_definition,
	type Db,
} from '@werkerai/db';
import {
	score_backfill_limit,
	score_scope_kinds,
	type ObservabilityRange,
	type RunScore,
	type ScoreDefinition,
	type ScoreDefinitionInput,
	type ScoreSummary,
} from '@werkerai/domain';
import { score_text_limits } from '@werkerai/rules';
import { is_id } from './ids.ts';
import { range_start } from './observability/observability.ts';

/** What is wrong with a definition as entered; empty when nothing is. */
export function score_problems(input: ScoreDefinitionInput) {
	const problems: string[] = [];
	const name = input.name.trim();
	const question = input.question.trim();

	if (!name) problems.push('Give the score a name.');

	if (name.length > score_text_limits.name)
		problems.push(
			`Keep the name to ${score_text_limits.name} characters.`,
		);

	if (!question)
		problems.push('Write the question the judge answers.');

	if (question.length > score_text_limits.question)
		problems.push(
			`Keep the question to ${score_text_limits.question} characters.`,
		);

	if (!score_scope_kinds.includes(input.scope_kind))
		problems.push('Choose which runs the score is about.');

	if (
		input.scope_kind !== 'all' &&
		!(input.scope_id && is_id(input.scope_id))
	)
		problems.push('Choose the agent, workflow or factory.');

	if (
		!Number.isInteger(input.sample_percent) ||
		input.sample_percent < 0 ||
		input.sample_percent > 100
	)
		problems.push('The sample is a whole number from 0 to 100.');

	return problems;
}

/** The workspace's score definitions, built-in ones first. */
export function list_scores(
	db: Db,
	workspace_id: string,
): Promise<ScoreDefinition[]> {
	return list_score_definitions(db, workspace_id);
}

/**
 * Adds a score definition (`id` null) or changes one. Problems are
 * thrown as a TypeError; null when there is no such definition.
 * Returns the definition's ID.
 */
export async function save_score(
	db: Db,
	workspace_id: string,
	id: string | null,
	input: ScoreDefinitionInput,
) {
	if (id !== null && !is_id(id)) return null;

	const problems = score_problems(input);

	if (problems.length) throw new TypeError(problems.join(' '));

	const saved = await save_score_definition(db, workspace_id, id, {
		name: input.name.trim(),
		question: input.question.trim(),
		scope_kind: input.scope_kind,
		scope_id: input.scope_kind === 'all' ? null : input.scope_id,
		sample_percent: input.sample_percent,
		include_trace: input.include_trace,
		enabled: input.enabled,
	});

	if ('id' in saved) return saved.id;

	if (saved.problem === 'scope')
		throw new TypeError(
			'That agent, workflow or factory is not in this workspace.',
		);

	return null;
}

/**
 * Puts the definition's last `count` finished runs up for scoring; a
 * worker judges them. Returns how many were queued (runs it already
 * has a verdict on are skipped); null when there is no such
 * definition. A count outside 1 to `score_backfill_limit` is thrown
 * as a TypeError.
 */
export async function queue_score_backfill(
	db: Db,
	workspace_id: string,
	definition_id: string,
	count: number,
) {
	if (!is_id(definition_id)) return null;

	if (
		!Number.isInteger(count) ||
		count < 1 ||
		count > score_backfill_limit
	)
		throw new TypeError(
			`Score between 1 and ${score_backfill_limit} runs at a time.`,
		);

	return db_queue_score_backfill(
		db,
		workspace_id,
		definition_id,
		count,
	);
}

/** A run's verdicts; empty for an ID that is not a run. */
export async function get_run_scores(
	db: Db,
	workspace_id: string,
	run_id: string,
): Promise<RunScore[]> {
	if (!is_id(run_id)) return [];

	return list_run_scores(db, workspace_id, run_id);
}

/**
 * Each definition with its verdicts over a range: how many passed,
 * failed, could not be scored or still wait, what judging cost, and
 * its newest failing runs.
 */
export async function get_score_summaries(
	db: Db,
	workspace_id: string,
	range: ObservabilityRange,
): Promise<ScoreSummary[]> {
	const overview = await read_score_overview(
		db,
		workspace_id,
		range_start(range),
	);

	return overview.definitions.map((definition) => {
		const counts = overview.counts.find(
			(item) => item.definition_id === definition.id,
		);

		return {
			definition,
			passed: counts?.passed ?? 0,
			failed: counts?.failed ?? 0,
			not_scored: counts?.not_scored ?? 0,
			queued: counts?.queued ?? 0,
			cost_usd: counts?.cost_usd ?? 0,
			failures: overview.failures.filter(
				(failure) => failure.definition_id === definition.id,
			),
		};
	});
}

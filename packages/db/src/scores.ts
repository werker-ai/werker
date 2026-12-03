import {
	builtin_score_sample_percent,
	builtin_scores,
	type RunScore,
	type ScoreDefinition,
	type ScoreDefinitionInput,
	type ScoreFailure,
	type ScoreVerdict,
} from '@werkerai/domain';
import type { Db, Queryable } from './client/client.ts';
import { is_starter_change_run } from './starters/changes.ts';

/** Channel notified when runs are put up for scoring. */
export const run_scores_queued_channel = 'run_scores_queued';

/**
 * Whether run `r` is one definition `d` is about. An agent's runs are
 * its own runs, the workflow runs with a step it does, and its turns
 * as a factory member.
 */
const in_scope = `(
	d.scope_kind = 'all'
	OR (d.scope_kind = 'workflow' AND r.workflow_id = d.scope_id)
	OR (d.scope_kind = 'factory' AND EXISTS (
		SELECT 1 FROM factory_turns ft
		WHERE ft.run_id = r.id AND ft.factory_id = d.scope_id))
	OR (d.scope_kind = 'agent' AND (
		r.agent_id = d.scope_id
		OR EXISTS (
			SELECT 1 FROM factory_turns ft
			WHERE ft.run_id = r.id AND ft.agent_id = d.scope_id)
		OR EXISTS (
			SELECT 1 FROM jsonb_array_elements(
				CASE WHEN jsonb_typeof(r.workflow->'steps') = 'array'
				THEN r.workflow->'steps' ELSE '[]'::jsonb END) step
			WHERE step->'agent'->>'id' = d.scope_id::text)))
)`;

/**
 * Whether run `r` can be scored: finished as done or failed, not a
 * factory member's turn that only read a message it was not sent, and
 * not a run that proposed a change to a starter or a factory's team.
 */
const scorable = `(
	r.status IN ('done', 'failed')
	AND NOT EXISTS (
		SELECT 1 FROM factory_turns ft
		WHERE ft.run_id = r.id AND ft.listening)
	AND NOT ${is_starter_change_run('r')}
)`;

/** Gives the workspace each built-in definition it does not have yet. */
async function ensure_builtin_scores(
	client: Queryable,
	workspace_id: string,
) {
	await client.query(
		`INSERT INTO observability.score_definitions
		   (workspace_id, name, question, sample_percent, builtin, include_trace)
		 SELECT $1, b.name, b.question, $3, b.key, b.include_trace
		 FROM jsonb_to_recordset($2::jsonb)
		   AS b (key text, name text, question text, include_trace boolean)
		 ON CONFLICT (workspace_id, builtin) DO NOTHING`,
		[
			workspace_id,
			JSON.stringify(builtin_scores),
			builtin_score_sample_percent,
		],
	);
}

const definition_columns = `d.id, d.name, d.question, d.scope_kind,
	d.scope_id, d.sample_percent, d.enabled, d.include_trace, d.builtin,
	d.updated_at::text,
	CASE d.scope_kind
	  WHEN 'agent' THEN (SELECT x.name FROM agents x WHERE x.id = d.scope_id)
	  WHEN 'workflow' THEN (SELECT x.name FROM workflows x WHERE x.id = d.scope_id)
	  WHEN 'factory' THEN (SELECT x.name FROM factories x WHERE x.id = d.scope_id)
	END AS scope_name`;

/**
 * The workspace's score definitions, built-in ones first. A workspace
 * reading them for the first time is given the built-in ones.
 */
export function list_score_definitions(db: Db, workspace_id: string) {
	return db.with_workspace(workspace_id, async (client) => {
		await ensure_builtin_scores(client, workspace_id);

		const { rows } = await client.query<ScoreDefinition>(
			`SELECT ${definition_columns}
			 FROM observability.score_definitions d
			 ORDER BY d.builtin IS NULL, d.created_at, d.name`,
		);

		return rows;
	});
}

/**
 * Adds a definition (`id` null) or changes one. Returns its ID;
 * `scope` when the agent, workflow or factory is not the workspace's, and
 * `missing` when there is no such definition to change.
 */
export function save_score_definition(
	db: Db,
	workspace_id: string,
	id: string | null,
	input: ScoreDefinitionInput,
): Promise<{ id: string } | { problem: 'scope' | 'missing' }> {
	return db.with_workspace(workspace_id, async (client) => {
		const scope = await client.query<{ found: boolean }>(
			`SELECT CASE $1::text
			   WHEN 'all' THEN true
			   WHEN 'agent' THEN EXISTS (SELECT 1 FROM agents WHERE id = $2)
			   WHEN 'workflow' THEN EXISTS (SELECT 1 FROM workflows WHERE id = $2)
			   WHEN 'factory' THEN EXISTS (SELECT 1 FROM factories WHERE id = $2)
			   ELSE false END AS found`,
			[input.scope_kind, input.scope_id],
		);

		if (!scope.rows[0]?.found) return { problem: 'scope' };

		const values = [
			input.name,
			input.question,
			input.scope_kind,
			input.scope_id,
			input.sample_percent,
			input.enabled,
			input.include_trace,
		];

		const saved = id
			? await client.query<{ id: string }>(
					`UPDATE observability.score_definitions
					 SET name = $1, question = $2, scope_kind = $3,
					     scope_id = $4, sample_percent = $5, enabled = $6,
					     include_trace = $7, updated_at = now()
					 WHERE id = $8 RETURNING id`,
					[...values, id],
				)
			: await client.query<{ id: string }>(
					`INSERT INTO observability.score_definitions
					   (name, question, scope_kind, scope_id, sample_percent,
					    enabled, include_trace, workspace_id)
					 VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
					[...values, workspace_id],
				);

		const row = saved.rows[0];

		return row ? { id: row.id } : { problem: 'missing' };
	});
}

/**
 * The enabled definitions a finished run is in the scope of, each
 * with its sampling rate. Empty for a run that cannot be scored.
 */
export function list_applicable_scores(
	db: Db,
	workspace_id: string,
	run_id: string,
) {
	return db.with_workspace(workspace_id, async (client) => {
		await ensure_builtin_scores(client, workspace_id);

		const { rows } = await client.query<{
			id: string;
			sample_percent: number;
		}>(
			`SELECT d.id, d.sample_percent
			 FROM observability.score_definitions d
			 JOIN runs r ON r.id = $1
			 WHERE d.enabled AND ${scorable} AND ${in_scope}`,
			[run_id],
		);

		return rows;
	});
}

/**
 * Puts a run up for scoring by these definitions. A run already
 * queued or scored for a definition is left as it is; returns how many
 * were added.
 */
export function insert_run_scores(
	db: Db,
	workspace_id: string,
	run_id: string,
	definition_ids: readonly string[],
) {
	if (!definition_ids.length) return Promise.resolve(0);

	return db.with_workspace(workspace_id, async (client) => {
		const inserted = await client.query(
			`INSERT INTO observability.run_scores (run_id, definition_id, workspace_id, source)
			 SELECT $1, d.id, $3, 'run_end'
			 FROM observability.score_definitions d WHERE d.id = ANY($2::uuid[])
			 ON CONFLICT (run_id, definition_id) DO NOTHING`,
			[run_id, definition_ids, workspace_id],
		);

		return inserted.rowCount ?? 0;
	});
}

/**
 * Puts the definition's last `count` scorable runs in its scope that
 * are not archived up for scoring, whatever its sampling rate. A run it already has a verdict
 * on is left alone; one that could not be scored is tried again.
 * Returns how many were queued; null when there is no such definition.
 */
export function queue_score_backfill(
	db: Db,
	workspace_id: string,
	definition_id: string,
	count: number,
) {
	return db.with_workspace(workspace_id, async (client) => {
		const known = await client.query(
			'SELECT 1 FROM observability.score_definitions WHERE id = $1',
			[definition_id],
		);

		if (!known.rowCount) return null;

		const queued = await client.query(
			`INSERT INTO observability.run_scores (run_id, definition_id, workspace_id, source)
			 SELECT r.id, d.id, d.workspace_id, 'backfill'
			 FROM observability.score_definitions d
			 JOIN runs r ON r.workspace_id = d.workspace_id
			 WHERE d.id = $1 AND r.archived_at IS NULL
			   AND ${scorable} AND ${in_scope}
			 ORDER BY r.finished_at DESC NULLS LAST
			 LIMIT $2
			 ON CONFLICT (run_id, definition_id) DO UPDATE
			 SET status = 'queued', source = 'backfill', queued_at = now(),
			     lease_until = NULL, question = NULL, reason = NULL,
			     judge = NULL, input_tokens = NULL, output_tokens = NULL,
			     cost_usd = NULL, scored_at = NULL
			 WHERE run_scores.status = 'not_scored'`,
			[definition_id, count],
		);

		return queued.rowCount ?? 0;
	});
}

/** A queued score a worker has claimed. */
export type ClaimedScore = {
	score_run_id: string;
	score_definition_id: string;
	score_workspace_id: string;
};

/**
 * Claims the oldest queued score no worker holds, across workspaces, for
 * `lease`; null when there is none.
 */
export async function claim_next_run_score(
	db: Db,
	lease: string,
): Promise<ClaimedScore | null> {
	const { rows } = await db.query<ClaimedScore>(
		'SELECT * FROM claim_next_run_score($1::interval)',
		[lease],
	);

	return rows[0] ?? null;
}

/** What a queued score asks, and the run it asks it of. */
export type ScoreJob = {
	question: string;
	/** The built-in definition it started as, else null. */
	builtin: string | null;
	include_trace: boolean;
	instructions: string;
	status: string;
	result: string | null;
	error: string | null;
	/** The run's workflow steps; empty without a workflow. */
	steps: { name?: string; instructions?: string }[];
};

/** The job of a score that is still queued; undefined once it is not. */
export function read_score_job(
	db: Db,
	workspace_id: string,
	run_id: string,
	definition_id: string,
) {
	return db.with_workspace(workspace_id, async (client) => {
		const { rows } = await client.query<ScoreJob>(
			`SELECT d.question, d.builtin, d.include_trace, r.instructions, r.status, r.result, r.error,
			        CASE WHEN jsonb_typeof(r.workflow->'steps') = 'array'
			        THEN r.workflow->'steps' ELSE '[]'::jsonb END AS steps
			 FROM observability.run_scores s
			 JOIN observability.score_definitions d ON d.id = s.definition_id
			 JOIN runs r ON r.id = s.run_id
			 WHERE s.run_id = $1 AND s.definition_id = $2
			   AND s.status = 'queued'`,
			[run_id, definition_id],
		);

		return rows[0];
	});
}

/**
 * Stores a verdict on a score that is still queued. False when it was
 * no longer queued (another worker stored one first): the first
 * verdict stands.
 */
export function save_run_score(
	db: Db,
	workspace_id: string,
	key: { run_id: string; definition_id: string; question: string },
	verdict: ScoreVerdict,
) {
	return db.with_workspace(workspace_id, async (client) => {
		const saved = await client.query(
			`UPDATE observability.run_scores
			 SET status = $3, question = $4, reason = $5, judge = $6,
			     input_tokens = $7, output_tokens = $8, cost_usd = $9,
			     scored_at = now(), lease_until = NULL
			 WHERE run_id = $1 AND definition_id = $2 AND status = 'queued'`,
			[
				key.run_id,
				key.definition_id,
				verdict.status,
				key.question,
				verdict.reason.slice(0, 1000),
				verdict.judge,
				verdict.input_tokens,
				verdict.output_tokens,
				verdict.cost_usd,
			],
		);

		return saved.rowCount === 1;
	});
}

/** A run's scores, in the order they were queued. */
export function list_run_scores(
	db: Db,
	workspace_id: string,
	run_id: string,
) {
	return db.with_workspace(workspace_id, async (client) => {
		const { rows } = await client.query<RunScore>(
			`SELECT s.run_id, s.definition_id, d.name AS definition_name,
			        coalesce(s.question, d.question) AS question,
			        s.status, s.reason, s.judge,
			        s.input_tokens::float, s.output_tokens::float,
			        s.cost_usd::float, s.source, s.queued_at::text,
			        s.scored_at::text
			 FROM observability.run_scores s
			 JOIN observability.score_definitions d ON d.id = s.definition_id
			 WHERE s.run_id = $1
			 ORDER BY s.queued_at, d.name`,
			[run_id],
		);

		return rows;
	});
}

/** One definition's verdicts counted. */
export type ScoreCounts = {
	definition_id: string;
	passed: number;
	failed: number;
	not_scored: number;
	queued: number;
	cost_usd: number;
};

/**
 * The workspace's definitions with their verdicts since a time: counts
 * and judging cost per definition, and each one's newest failing runs
 * (at most `failure_limit` each).
 */
export function read_score_overview(
	db: Db,
	workspace_id: string,
	since: Date,
	failure_limit = 20,
) {
	return db.with_workspace(workspace_id, async (client) => {
		await ensure_builtin_scores(client, workspace_id);

		const definitions = await client.query<ScoreDefinition>(
			`SELECT ${definition_columns}
			 FROM observability.score_definitions d
			 ORDER BY d.builtin IS NULL, d.created_at, d.name`,
		);

		const counts = await client.query<ScoreCounts>(
			`SELECT s.definition_id,
			        count(*) FILTER (WHERE s.status = 'pass')::int AS passed,
			        count(*) FILTER (WHERE s.status = 'fail')::int AS failed,
			        count(*) FILTER (WHERE s.status = 'not_scored')::int AS not_scored,
			        count(*) FILTER (WHERE s.status = 'queued')::int AS queued,
			        coalesce(sum(s.cost_usd), 0)::float AS cost_usd
			 FROM observability.run_scores s
			 WHERE coalesce(s.scored_at, s.queued_at) >= $1
			 GROUP BY s.definition_id`,
			[since],
		);

		const failures = await client.query<ScoreFailure>(
			`SELECT f.definition_id, f.run_id, f.instructions,
			        f.workflow_name, f.agent_name, f.reason, f.scored_at
			 FROM (
			   SELECT s.definition_id, s.run_id, r.instructions,
			          w.name AS workflow_name, a.name AS agent_name,
			          s.reason, s.scored_at::text,
			          row_number() OVER (
			            PARTITION BY s.definition_id
			            ORDER BY s.scored_at DESC) AS place,
			          s.scored_at AS at
			   FROM observability.run_scores s
			   JOIN runs r ON r.id = s.run_id
			   LEFT JOIN workflows w ON w.id = r.workflow_id
			   LEFT JOIN agents a ON a.id = r.agent_id
			   WHERE s.status = 'fail' AND s.scored_at >= $1
			 ) f
			 WHERE f.place <= $2
			 ORDER BY f.at DESC`,
			[since, failure_limit],
		);

		return {
			definitions: definitions.rows,
			counts: counts.rows,
			failures: failures.rows,
		};
	});
}

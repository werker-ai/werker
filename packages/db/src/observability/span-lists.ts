/**
 * Runs and failures since a time, as lists: the newest few as a plain
 * read, or a page searched, filtered and sorted in the database
 * (list-page.ts), so a search finds rows from the whole range.
 */

import type {
	FailureRow,
	ListPage,
	ListQuery,
	RunStats,
} from '@werkerai/domain';
import type { Db } from '../client/client.ts';
import { read_list_page, type ListSource } from '../list-page.ts';

const iso = (column: string) =>
	`to_char(${column} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`;

/**
 * Each run with spans since `$1`, with what its spans add up to. Rows
 * carry the first 200 characters of the instructions, enough for a
 * run's title; the whole text is only searched.
 */
const run_rows = `(
	SELECT r.id AS run_id, r.instructions AS all_instructions,
	       left(r.instructions, 200) AS instructions,
	       w.name AS workflow_name, a.name AS agent_name,
	       coalesce(w.name, a.name) AS made_by,
	       r.model_id AS model, r.status,
	       max(s.started_at) AS last_started,
	       max(s.started_at + make_interval(secs => coalesce(s.duration_ms, 0) / 1000.0)) AS last_at,
	       r.started_at AS started, r.finished_at AS finished,
	       count(*) FILTER (WHERE s.kind = 'turn')::int AS turns,
	       count(*) FILTER (WHERE s.kind = 'tool')::int AS tool_calls,
	       count(*) FILTER (WHERE s.kind = 'tool' AND s.is_error)::int AS tool_errors,
	       coalesce(sum(s.input_tokens), 0)::float AS input_tokens,
	       coalesce(sum(s.output_tokens), 0)::float AS output_tokens,
	       coalesce(sum(s.cache_read_tokens), 0)::float AS cache_read_tokens,
	       coalesce(sum(s.cost_usd), 0)::float AS cost_usd
	FROM observability.run_spans s
	JOIN runs r ON r.id = s.run_id
	LEFT JOIN workflows w ON w.id = r.workflow_id
	LEFT JOIN agents a ON a.id = r.agent_id
	WHERE s.started_at >= $1
	GROUP BY r.id, w.name, a.name
) AS runs`;

const run_columns = `run_id, instructions, workflow_name, agent_name,
	model, status, ${iso('last_at')} AS last_ts,
	${iso('started')} AS started_at, ${iso('finished')} AS finished_at,
	turns, tool_calls, tool_errors, input_tokens, output_tokens,
	cache_read_tokens, cost_usd`;

/** Runs since a time, most recently active first. */
export function read_run_stats(
	db: Db,
	workspace_id: string,
	since: Date,
	limit: number,
) {
	return db.with_workspace(workspace_id, async (client) => {
		const { rows } = await client.query<RunStats>(
			`SELECT ${run_columns} FROM ${run_rows}
			 ORDER BY last_started DESC, run_id LIMIT $2`,
			[since, Math.min(Math.max(limit, 1), 500)],
		);

		return rows;
	});
}

/**
 * A page of the runs since a time. Sorts and filters are keyed by the
 * runs table's columns (observability/runs-table.svelte); `run` filters
 * by the workflow or agent a run belongs to.
 */
export function read_run_stats_page(
	db: Db,
	workspace_id: string,
	since: Date,
	query: ListQuery,
): Promise<ListPage<RunStats>> {
	return db.with_workspace(workspace_id, (client) =>
		read_list_page<RunStats>(
			client,
			{
				select: run_columns,
				from: run_rows,
				params: [since],
				search: [
					'all_instructions',
					'workflow_name',
					'agent_name',
					'model',
					'run_id::text',
				],
				filters: { run: 'made_by', model: 'model' },
				sorts: {
					run: 'coalesce(made_by, instructions)',
					model: 'model',
					turns: 'turns',
					tool_errors: 'tool_errors',
					tokens: 'input_tokens + output_tokens',
					cost: 'cost_usd',
					duration: 'coalesce(finished, now()) - started',
					last_active: 'last_at',
				},
				order: 'last_started DESC, run_id',
			} satisfies ListSource,
			query,
		),
	);
}

/**
 * Failed tool calls and model calls since `$1`, each with the trace
 * span to open. Rows carry the start of the run's instructions and of
 * the error; the run's trace has the whole of both, and the whole
 * error is searched.
 */
const failure_rows = `(
	SELECT CASE WHEN s.kind = 'turn' THEN 'model' ELSE 'tool' END AS kind,
	       s.run_id, left(r.instructions, 200) AS instructions,
	       w.name AS workflow_name, a.name AS agent_name,
	       coalesce(w.name, a.name) AS made_by,
	       s.started_at,
	       coalesce(s.tool_name, s.model, 'unknown') AS name,
	       s.conversation_id || '/' ||
	         CASE WHEN s.kind = 'turn' THEN 'model:' ELSE '' END ||
	         s.span_key AS span_id,
	       s.error_text AS all_error_text,
	       left(s.error_text, 1000) AS error_text,
	       s.exit_code, s.duration_ms
	FROM observability.run_spans s
	JOIN runs r ON r.id = s.run_id
	LEFT JOIN workflows w ON w.id = r.workflow_id
	LEFT JOIN agents a ON a.id = r.agent_id
	WHERE s.started_at >= $1
	  AND ((s.kind = 'tool' AND s.is_error)
	    OR (s.kind = 'turn' AND s.stop_reason = 'error'))
) AS failures`;

const failure_columns = `kind, run_id, instructions, workflow_name,
	agent_name, ${iso('started_at')} AS ts, name, span_id, error_text,
	exit_code, duration_ms`;

/** Failed tool and model calls since a time, newest first. */
export function read_failures(
	db: Db,
	workspace_id: string,
	since: Date,
	limit: number,
) {
	return db.with_workspace(workspace_id, async (client) => {
		const { rows } = await client.query<FailureRow>(
			`SELECT ${failure_columns} FROM ${failure_rows}
			 ORDER BY started_at DESC, span_id LIMIT $2`,
			[since, Math.min(Math.max(limit, 1), 200)],
		);

		return rows;
	});
}

/**
 * A page of the failures since a time. Sorts and filters are keyed by
 * the failures table's columns (observability/failures-table.svelte).
 */
export function read_failures_page(
	db: Db,
	workspace_id: string,
	since: Date,
	query: ListQuery,
): Promise<ListPage<FailureRow>> {
	return db.with_workspace(workspace_id, (client) =>
		read_list_page<FailureRow>(
			client,
			{
				select: failure_columns,
				from: failure_rows,
				params: [since],
				search: [
					'name',
					'all_error_text',
					'instructions',
					'workflow_name',
					'agent_name',
					'run_id::text',
				],
				filters: { name: 'name', kind: 'kind', run: 'made_by' },
				sorts: {
					when: 'started_at',
					name: 'name',
					duration: 'duration_ms',
				},
				order: 'started_at DESC, span_id',
			} satisfies ListSource,
			query,
		),
	);
}

import type { RunSpan } from '@werkerai/domain';
import type { Db } from '../client/client.ts';

/** Channel notified with a run ID each time its spans are saved. */
export const run_spans_channel = 'run_spans';

/** Rows per insert, to keep one statement's parameters small. */
const batch = 500;

/**
 * Saves a run's spans. Keyed on the run, the conversation and the
 * span, so writing the same spans again (after a resume or a restart)
 * replaces them instead of adding to them. Tells whoever watches the
 * run's trace, once the rows are committed.
 */
export function save_run_spans(
	db: Db,
	workspace_id: string,
	run_id: string,
	spans: readonly RunSpan[],
) {
	if (!spans.length) return Promise.resolve();

	return db.with_workspace(workspace_id, async (client) => {
		for (let start = 0; start < spans.length; start += batch) {
			await client.query(
				`INSERT INTO observability.run_spans (
				   workspace_id, run_id, conversation_id, span_key,
				   conversation_kind, step_resume, step_position, seq,
				   turn_index, kind, started_at, duration_ms, model,
				   response_model, input_tokens, output_tokens,
				   cache_read_tokens, cache_write_tokens, cost_usd,
				   stop_reason, tool_name, tool_call_id,
				   parent_tool_call_id, turn_key, is_error, error_text,
				   exit_code, input_summary, output_summary)
				 SELECT $1, $2, s.conversation_id, s.span_key,
				   s.conversation_kind, s.step_resume, s.step_position, s.seq,
				   s.turn_index, s.kind, s.started_at, s.duration_ms, s.model,
				   s.response_model, s.input_tokens, s.output_tokens,
				   s.cache_read_tokens, s.cache_write_tokens, s.cost_usd,
				   s.stop_reason, s.tool_name, s.tool_call_id,
				   s.parent_tool_call_id, s.turn_key, s.is_error, s.error_text,
				   s.exit_code, s.input_summary, s.output_summary
				 FROM jsonb_to_recordset($3::jsonb) AS s (
				   conversation_id text, span_key text, conversation_kind text,
				   step_resume integer, step_position integer, seq integer,
				   turn_index integer, kind text, started_at timestamptz,
				   duration_ms integer, model text, response_model text,
				   input_tokens bigint, output_tokens bigint,
				   cache_read_tokens bigint, cache_write_tokens bigint,
				   cost_usd numeric, stop_reason text, tool_name text,
				   tool_call_id text, parent_tool_call_id text, turn_key text,
				   is_error boolean, error_text text, exit_code integer,
				   input_summary text, output_summary text)
				 ON CONFLICT (run_id, conversation_id, span_key) DO UPDATE SET
				   -- A conversation written at a step's end keeps its step
				   -- when the run's end writes it again without one.
				   conversation_kind = CASE
				     WHEN EXCLUDED.conversation_kind = 'other'
				     THEN run_spans.conversation_kind
				     ELSE EXCLUDED.conversation_kind END,
				   step_resume = coalesce(EXCLUDED.step_resume, run_spans.step_resume),
				   step_position = coalesce(EXCLUDED.step_position, run_spans.step_position),
				   seq = EXCLUDED.seq, turn_index = EXCLUDED.turn_index,
				   started_at = EXCLUDED.started_at,
				   duration_ms = EXCLUDED.duration_ms, model = EXCLUDED.model,
				   response_model = EXCLUDED.response_model,
				   input_tokens = EXCLUDED.input_tokens,
				   output_tokens = EXCLUDED.output_tokens,
				   cache_read_tokens = EXCLUDED.cache_read_tokens,
				   cache_write_tokens = EXCLUDED.cache_write_tokens,
				   cost_usd = EXCLUDED.cost_usd,
				   stop_reason = EXCLUDED.stop_reason,
				   tool_name = EXCLUDED.tool_name,
				   tool_call_id = EXCLUDED.tool_call_id,
				   parent_tool_call_id = EXCLUDED.parent_tool_call_id,
				   turn_key = EXCLUDED.turn_key, is_error = EXCLUDED.is_error,
				   error_text = EXCLUDED.error_text,
				   exit_code = EXCLUDED.exit_code,
				   input_summary = EXCLUDED.input_summary,
				   output_summary = EXCLUDED.output_summary,
				   updated_at = now()`,
				[
					workspace_id,
					run_id,
					JSON.stringify(spans.slice(start, start + batch)),
				],
			);
		}

		await client.query('SELECT pg_notify($1, $2)', [
			run_spans_channel,
			run_id,
		]);
	});
}

const span_columns = `conversation_id, span_key, conversation_kind,
	step_resume, step_position, seq, turn_index, kind,
	to_char(started_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS started_at,
	duration_ms, model, response_model,
	input_tokens::float, output_tokens::float, cache_read_tokens::float,
	cache_write_tokens::float, cost_usd::float, stop_reason, tool_name,
	tool_call_id, parent_tool_call_id, turn_key, is_error, error_text,
	exit_code, input_summary, output_summary`;

/** The most spans one run's trace shows. */
const run_span_limit = 10_000;

/** A run's spans, oldest first. */
export function list_run_spans(
	db: Db,
	workspace_id: string,
	run_id: string,
) {
	return db.with_workspace(workspace_id, async (client) => {
		const { rows } = await client.query<RunSpan>(
			`SELECT ${span_columns} FROM observability.run_spans
			 WHERE run_id = $1
			 ORDER BY started_at, conversation_id, seq, span_key
			 LIMIT $2`,
			[run_id, run_span_limit],
		);

		return rows;
	});
}

/** One of a run's spans, by its key; null when the run has no such span. */
export async function read_run_span(
	db: Db,
	workspace_id: string,
	run_id: string,
	key: Pick<RunSpan, 'conversation_id' | 'span_key'>,
): Promise<RunSpan | null> {
	return db.with_workspace(workspace_id, async (client) => {
		const { rows } = await client.query<RunSpan>(
			`SELECT ${span_columns} FROM observability.run_spans
			 WHERE run_id = $1 AND conversation_id = $2 AND span_key = $3`,
			[run_id, key.conversation_id, key.span_key],
		);

		return rows[0] ?? null;
	});
}

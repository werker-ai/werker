import type {
	RunSpan,
	RunTimeline,
	SpanText,
	TimelineSpan,
	ToolSpanRow,
	TraceMetrics,
	TurnSpanRow,
} from '@werkerai/domain';

/**
 * A run's trace from its stored spans, in the shapes of my-pi's
 * pi-observability (`src/timeline.ts` and the `turn_spans` and
 * `tool_spans` views). There one run is one prompt; here it is one
 * conversation: a workflow step, or generation.
 */

/** A trace span's ID: the model part of a turn has its own. */
export function trace_span_id(
	span: Pick<RunSpan, 'conversation_id' | 'span_key' | 'kind'>,
) {
	return `${span.conversation_id}/${span.kind === 'turn' ? 'model:' : ''}${span.span_key}`;
}

/**
 * The stored span a trace span ID names, as `trace_span_id` built it.
 * Null for a call a tool made (`nested:`), which keeps no text, and
 * for an ID it did not build.
 */
export function trace_span_key(
	id: string,
): Pick<RunSpan, 'conversation_id' | 'span_key' | 'kind'> | null {
	const match = /^(.+?)\/(model:)?((?:turn|tool):.+)$/.exec(id);

	if (!match) return null;

	const [, conversation_id, model, span_key] = match;

	return {
		conversation_id: conversation_id!,
		span_key: span_key!,
		kind: model ? 'turn' : 'tool',
	};
}

/** As my-pi's trace detail: one line, at most 160 characters. */
const preview_chars = 160;

function preview(text: string | null): string | null {
	const line = text?.trim().replace(/\s+/g, ' ');

	if (!line) return null;

	return line.length > preview_chars
		? `${line.slice(0, preview_chars)}…`
		: line;
}

/** The response limit the worker cuts text at (packages/runtime). */
const response_chars = 16_000;

type Mutable = {
	-readonly [K in keyof TimelineSpan]: K extends 'children'
		? Mutable[]
		: TimelineSpan[K];
};

const at = (span: Pick<RunSpan, 'started_at'>) =>
	Date.parse(span.started_at);

const end_of = (span: RunSpan) => at(span) + (span.duration_ms ?? 0);

/** A conversation's spans, grouped, in the order each started. */
function conversations(spans: readonly RunSpan[]) {
	const groups = new Map<string, RunSpan[]>();

	for (const span of spans) {
		const group = groups.get(span.conversation_id) ?? [];
		group.push(span);
		groups.set(span.conversation_id, group);
	}

	return [...groups.values()]
		.map((group) => group.toSorted((a, b) => a.seq - b.seq))
		.sort((a, b) => Math.min(...a.map(at)) - Math.min(...b.map(at)));
}

/** A model call or a tool call, timed from the trace's first span. */
function leaf(span: RunSpan, origin: number): Mutable {
	const offset = (ms: number) => Math.max(0, ms - origin);
	const start = at(span);
	const open = span.duration_ms === null;
	const model = span.kind === 'turn';
	const failed = model ? span.stop_reason === 'error' : span.is_error;

	const shown =
		model && span.response_model
			? `${span.model} → ${span.response_model}`
			: (span.model ?? 'Model call');

	const base: Mutable = {
		id: trace_span_id(span),
		kind: model ? 'model' : 'tool',
		name: model ? shown : (span.tool_name ?? 'tool'),
		detail: model ? span.stop_reason : preview(span.input_summary),
		start_ts: span.started_at,
		start_ms: offset(start),
		end_ms: offset(start + (span.duration_ms ?? 0)),
		duration_ms: span.duration_ms ?? 0,
		open,
		error: failed,
		error_text: span.error_text,
		exit_code: span.exit_code,
		lane: 0,
		input_tokens: model ? span.input_tokens : null,
		output_tokens: model ? span.output_tokens : null,
		cache_read_tokens: model ? span.cache_read_tokens : null,
		cost_usd: model ? span.cost_usd : null,
		children: [],
	};

	if (model) {
		base.requested_model = span.model ?? undefined;
		base.response_model = span.response_model ?? undefined;
	}

	return base;
}

/** What a span said: a model call's response, a tool call's input and output. */
export function span_text(
	span: Pick<RunSpan, 'kind' | 'input_summary' | 'output_summary'>,
): SpanText {
	if (span.kind === 'turn')
		return {
			response_text: span.output_summary ?? '',
			response_text_truncated:
				(span.output_summary?.length ?? 0) > response_chars,
		};

	return {
		input_text: span.input_summary,
		output_text: span.output_summary,
	};
}

/**
 * A conversation's turns, in order: each holds its model call and its
 * tool calls, with nested calls under the call that made them.
 */
function turns_of(group: readonly RunSpan[], origin: number) {
	const tools = new Map<string, Mutable>();
	const turns: Mutable[] = [];

	for (const span of group) {
		if (span.kind === 'turn') {
			const model = leaf(span, origin);

			turns.push({
				...model,
				id: `${span.conversation_id}/${span.span_key}`,
				kind: 'turn',
				name: `Turn ${turns.length + 1}`,
				detail: null,
				error: false,
				error_text: null,
				interrupted: span.stop_reason === 'aborted',
				input_tokens: null,
				output_tokens: null,
				cache_read_tokens: null,
				cost_usd: null,
				children: [model],
			});
			continue;
		}

		const tool = leaf(span, origin);
		tools.set(span.tool_call_id ?? span.span_key, tool);

		const parent = span.parent_tool_call_id
			? tools.get(span.parent_tool_call_id)
			: turns.find(
					(turn) =>
						turn.id === `${span.conversation_id}/${span.turn_key}`,
				);

		parent?.children.push(tool);
	}

	for (const turn of turns) close_to_children(turn);

	return turns;
}

/** One conversation's run, over its turns. */
function run_of(
	group: readonly RunSpan[],
	origin: number,
	name: (span: RunSpan) => string,
) {
	const turns = turns_of(group, origin);
	const first = group[0]!;
	const start_ms = Math.min(...turns.map((turn) => turn.start_ms));
	const end_ms = Math.max(...turns.map((turn) => turn.end_ms));

	const run: Mutable = {
		id: `run:${first.conversation_id}`,
		kind: 'run',
		name: name(first),
		detail: null,
		start_ts: new Date(origin + start_ms).toISOString(),
		start_ms,
		end_ms,
		duration_ms: Math.max(0, end_ms - start_ms),
		open: false,
		interrupted: turns.some((turn) => turn.interrupted),
		generation: first.conversation_kind === 'generation',
		error: false,
		error_text: null,
		exit_code: null,
		lane: 0,
		input_tokens: null,
		output_tokens: null,
		cache_read_tokens: null,
		cost_usd: null,
		children: turns,
	};

	assign_lanes(run);

	return run;
}

/**
 * The nested trace: one run per conversation, named by `name`; under
 * it turns; under each turn the model call and its tool calls, with
 * nested calls under the call that made them.
 */
export function build_timeline(
	spans: readonly RunSpan[],
	name: (span: RunSpan) => string,
): RunTimeline {
	if (spans.length === 0)
		return { start_ts: null, end_ms: 0, runs: [] };

	const origin = Math.min(...spans.map(at));

	const runs = conversations(spans).map((group) =>
		run_of(group, origin, name),
	);

	return {
		start_ts: new Date(origin).toISOString(),
		end_ms: Math.max(0, ...runs.map((run) => run.end_ms)),
		runs: runs.filter((run) => run.children.length > 0),
	};
}

/** A turn lasts until the last of its parts ends. */
function close_to_children(span: Mutable): void {
	for (const child of span.children) close_to_children(child);

	const end = Math.max(
		span.end_ms,
		...span.children.map((child) => child.end_ms),
	);

	if (span.kind === 'turn' || span.kind === 'tool') {
		span.end_ms = end;

		if (span.kind === 'turn')
			span.duration_ms = Math.max(0, end - span.start_ms);
	}
}

/** Puts overlapping tool calls under one parent on separate rows. */
function assign_lanes(span: Mutable): void {
	const lane_ends: number[] = [];

	const tool_children = span.children
		.filter((child) => child.kind === 'tool')
		.sort((a, b) => a.start_ms - b.start_ms);

	for (const tool of tool_children) {
		let lane = lane_ends.findIndex((end) => end <= tool.start_ms);

		if (lane === -1) lane = lane_ends.length;
		lane_ends[lane] = tool.end_ms;
		tool.lane = lane;
	}

	for (const child of span.children) assign_lanes(child);
}

/**
 * One row per turn, as my-pi's `turn_spans`: from the model call's
 * start to the end of its last tool call, with model time, tool time
 * and the turn's calls. Tool time adds up top-level calls only.
 */
export function turn_rows(spans: readonly RunSpan[]): TurnSpanRow[] {
	return conversations(spans).flatMap((group) =>
		group
			.filter((span) => span.kind === 'turn')
			.map((turn) => {
				const tools = group.filter(
					(span) =>
						span.kind === 'tool' && span.turn_key === turn.span_key,
				);

				const top = tools.filter(
					(span) => span.parent_tool_call_id === null,
				);

				const end = Math.max(end_of(turn), ...top.map(end_of));

				return {
					key: `${turn.conversation_id}/${turn.span_key}`,
					turn_index: turn.turn_index,
					start_ts: turn.started_at,
					end_ts: new Date(end).toISOString(),
					interrupted: turn.stop_reason === 'aborted',
					duration_ms: Math.max(0, end - at(turn)),
					stop_reason: turn.stop_reason,
					provider_ms: turn.duration_ms,
					tool_ms: top.length
						? top.reduce(
								(sum, span) => sum + (span.duration_ms ?? 0),
								0,
							)
						: null,
					tool_calls: tools.length,
					tool_errors: tools.filter((span) => span.is_error).length,
					input_tokens: turn.input_tokens,
					output_tokens: turn.output_tokens,
					cache_read_tokens: turn.cache_read_tokens,
					cache_write_tokens: turn.cache_write_tokens,
					cost_usd: turn.cost_usd,
				};
			}),
	);
}

/** One row per tool call, as my-pi's `tool_spans`, oldest first. */
export function tool_rows(spans: readonly RunSpan[]): ToolSpanRow[] {
	return spans
		.filter((span) => span.kind === 'tool')
		.toSorted((a, b) => at(a) - at(b))
		.map((span) => ({
			tool_call_id: span.tool_call_id ?? span.span_key,
			span_id: trace_span_id(span),
			tool_name: span.tool_name,
			start_ts: span.started_at,
			end_ts:
				span.duration_ms === null
					? null
					: new Date(end_of(span)).toISOString(),
			duration_ms: span.duration_ms,
			is_error: span.is_error,
			error_text: span.error_text,
			exit_code: span.exit_code,
			parent_tool_call_id: span.parent_tool_call_id,
		}));
}

/** The run's tiles, as my-pi's trace metrics. */
export function trace_metrics(
	spans: readonly RunSpan[],
	timeline: RunTimeline,
): TraceMetrics {
	const sum = (pick: (span: RunSpan) => number) =>
		spans.reduce((total, span) => total + pick(span), 0);

	const tools = spans.filter((span) => span.kind === 'tool');
	const first = timeline.runs[0];

	return {
		cost_usd: sum((span) => span.cost_usd),
		input_tokens: sum((span) => span.input_tokens),
		output_tokens: sum((span) => span.output_tokens),
		total_tokens: sum(
			(span) =>
				span.input_tokens +
				span.output_tokens +
				span.cache_read_tokens +
				span.cache_write_tokens,
		),
		turns: spans.filter((span) => span.kind === 'turn').length,
		elapsed_ms: first ? timeline.end_ms - first.start_ms : 0,
		tool_calls: tools.length,
		tool_failures: tools.filter((span) => span.is_error).length,
	};
}

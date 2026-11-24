/**
 * Run traces and the cost of a unit of work. The worker reads each
 * model turn and tool call back from a run's durable conversations and
 * stores one span per turn and per call (`run_spans`); the trace,
 * overview and tools views are ported from my-pi's pi-observability
 * package and read those rows. The prices an operator sets for sandbox
 * time and service calls turn the rest of a run into money. See
 * docs/observability.md.
 */

import type { SandboxAdapterName } from './instance.ts';
import type { RunStatus } from './runs.ts';

/** A model turn (one model response) or one tool call. */
export type SpanKind = 'turn' | 'tool';

/**
 * Which conversation a span is in: workflow generation, a workflow
 * step, a factory member's step, the run's own conversation (a run
 * without a workflow), or one Werker does not place.
 */
export const conversation_kinds = [
	'generation',
	'step',
	'factory_turn',
	'run',
	'other',
] as const;

export type ConversationKind = (typeof conversation_kinds)[number];

/** One stored span, as the worker writes it and the web app reads it. */
export type RunSpan = {
	/**
	 * Unique within its conversation: `turn:<entry>:<message>` for a
	 * model turn, `tool:<call id>` for a tool call, and
	 * `nested:<parent call id>:<call id>` for a call a tool made.
	 */
	readonly span_key: string;
	readonly conversation_id: string;
	readonly conversation_kind: ConversationKind;
	/** The run segment (resumes before it) and step, from 0; null outside a step. */
	readonly step_resume: number | null;
	readonly step_position: number | null;
	/** Order within its conversation. */
	readonly seq: number;
	/** The turn's place after its prompt, from 0; a tool call has its turn's. */
	readonly turn_index: number | null;
	readonly kind: SpanKind;
	/** ISO time it started. Estimated for nested calls (see docs). */
	readonly started_at: string;
	/** Null when not recorded. */
	readonly duration_ms: number | null;
	/** `provider/model` asked for, for turns. */
	readonly model: string | null;
	/** The model the provider says answered, when it differs. */
	readonly response_model: string | null;
	readonly input_tokens: number;
	readonly output_tokens: number;
	readonly cache_read_tokens: number;
	readonly cache_write_tokens: number;
	/** US dollars at the provider catalog's prices. */
	readonly cost_usd: number;
	/** How a turn ended: `stop`, `toolUse`, `error`, `aborted`, … */
	readonly stop_reason: string | null;
	readonly tool_name: string | null;
	readonly tool_call_id: string | null;
	/** The tool call that made this one, for nested calls. */
	readonly parent_tool_call_id: string | null;
	/** The turn that asked for this tool call. */
	readonly turn_key: string | null;
	readonly is_error: boolean;
	/** Redacted. */
	readonly error_text: string | null;
	readonly exit_code: number | null;
	/**
	 * Redacted summaries. Turn: the prompt before it (input) and its
	 * visible text (output). Tool: its input and its output.
	 */
	readonly input_summary: string | null;
	readonly output_summary: string | null;
};

/** A run's spans added up: per step, or per model. */
export type SpanTotals = {
	readonly turns: number;
	readonly tool_calls: number;
	readonly errors: number;
	readonly input_tokens: number;
	readonly output_tokens: number;
	readonly cache_read_tokens: number;
	readonly cache_write_tokens: number;
	readonly cost_usd: number;
	/** Time in model turns and in top-level tool calls. */
	readonly model_ms: number;
	readonly tool_ms: number;
};

export type StepTotals = SpanTotals & {
	readonly step_resume: number | null;
	readonly step_position: number | null;
	readonly conversation_kind: ConversationKind;
};

export type ModelTotals = SpanTotals & { readonly model: string };

// Trace views, in the shapes of my-pi's pi-observability.

export type TimelineSpanKind = 'run' | 'turn' | 'model' | 'tool';

/**
 * One bar in a run's trace. A `run` is one conversation (a step, or
 * generation); under it, turns; under each, the model call and tool
 * calls, with nested calls under the call that made them. Times are ms
 * from the trace's first span.
 */
export type TimelineSpan = {
	readonly id: string;
	readonly kind: TimelineSpanKind;
	/** Run: step name. Turn: "Turn n". Model: model id. Tool: name. */
	readonly name: string;
	/** Tool: command, path, query or code. Model: stop reason. */
	readonly detail: string | null;
	readonly requested_model?: string;
	readonly response_model?: string;
	/** Redacted visible assistant text. */
	readonly response_text?: string;
	readonly response_text_truncated?: boolean;
	/** Tool: its redacted input. */
	readonly input_text?: string | null;
	/** Tool: its redacted output. */
	readonly output_text?: string | null;
	readonly start_ts: string;
	readonly start_ms: number;
	readonly end_ms: number;
	readonly duration_ms: number;
	/** No result recorded: still running, or the run stopped. */
	readonly open: boolean;
	readonly interrupted?: boolean;
	/** Run: the conversation that created the work, not one of its steps. */
	readonly generation?: boolean;
	readonly error: boolean;
	readonly error_text: string | null;
	readonly exit_code: number | null;
	readonly lane: number;
	readonly input_tokens: number | null;
	readonly output_tokens: number | null;
	readonly cache_read_tokens: number | null;
	readonly cost_usd: number | null;
	readonly children: readonly TimelineSpan[];
};

export type RunTimeline = {
	readonly start_ts: string | null;
	readonly end_ms: number;
	readonly runs: readonly TimelineSpan[];
};

/** One turn: a model response and the tool calls it asked for. */
export type TurnSpanRow = {
	readonly key: string;
	readonly turn_index: number | null;
	readonly start_ts: string;
	readonly end_ts: string;
	readonly interrupted: boolean;
	readonly duration_ms: number;
	readonly stop_reason: string | null;
	readonly provider_ms: number | null;
	readonly tool_ms: number | null;
	readonly tool_calls: number;
	readonly tool_errors: number;
	readonly input_tokens: number | null;
	readonly output_tokens: number | null;
	readonly cache_read_tokens: number | null;
	readonly cache_write_tokens: number | null;
	readonly cost_usd: number | null;
};

export type ToolSpanRow = {
	readonly tool_call_id: string;
	/** The trace span, for linking to it. */
	readonly span_id: string;
	readonly tool_name: string | null;
	readonly start_ts: string;
	readonly end_ts: string | null;
	readonly duration_ms: number | null;
	readonly is_error: boolean;
	readonly error_text: string | null;
	readonly exit_code: number | null;
	readonly parent_tool_call_id: string | null;
};

/** The run's tiles. */
export type TraceMetrics = {
	readonly cost_usd: number;
	readonly input_tokens: number;
	readonly output_tokens: number;
	/** Including cache reads and writes. */
	readonly total_tokens: number;
	readonly turns: number;
	readonly elapsed_ms: number;
	readonly tool_calls: number;
	readonly tool_failures: number;
};

// Cost of a unit of work (Werker only).

/** An operator's price for an adapter's sandbox time, in US dollars. */
export type SandboxPrice = {
	readonly adapter: SandboxAdapterName;
	/** Per CPU per second; null when not set. */
	readonly cpu_second: number | null;
	/** Per GiB of memory per second; null when not set. */
	readonly gib_second: number | null;
};

/** An operator's price per call of a service (such as `tavily`). */
export type ServicePrice = {
	readonly service: string;
	readonly per_call: number;
};

/** The instance's price list: what sandbox time and service calls cost. */
export type PriceList = {
	readonly sandboxes: readonly SandboxPrice[];
	readonly services: readonly ServicePrice[];
};

/**
 * The size a sandbox is priced at when its run recorded none: the
 * provider's own default. Null where there is no fixed default (a
 * Docker container without limits may use the whole host), so its
 * time is shown without a price.
 */
export const sandbox_default_size: Readonly<
	Record<
		SandboxAdapterName,
		{ readonly cpus: number; readonly memory_mb: number } | null
	>
> = {
	'docker-gvisor': null,
	// Daytona's documented default sandbox: 1 vCPU, 1 GiB.
	daytona: { cpus: 1, memory_mb: 1024 },
	// Docker's smallest size, used when no limits are set.
	'docker-cloud': { cpus: 1, memory_mb: 2048 },
};

/** One sandbox's running time, with the size its events recorded. */
export type SandboxUsage = {
	readonly run_id: string;
	readonly adapter: string | null;
	readonly cpus: number | null;
	readonly memory_mb: number | null;
	readonly seconds: number;
};

/** Calls to one service in one run, from `service.called` events. */
export type ServiceCalls = {
	readonly run_id: string;
	/** The registry service (such as `tavily`), else the adapter. */
	readonly service: string;
	readonly calls: number;
};

/**
 * What a unit of work cost, in three parts. A part with usage and no
 * price has a null cost: it is shown as time or calls, never a made-up
 * figure, and `complete` is false.
 */
export type CostParts = {
	readonly model_cost: number;
	readonly sandbox_seconds: number;
	readonly sandbox_cost: number | null;
	readonly service_calls: number;
	readonly service_cost: number | null;
	/** The priced parts added up. */
	readonly total: number;
	readonly complete: boolean;
};

/** Everything the run page's trace and cost views need. */
export type RunTrace = {
	readonly timeline: RunTimeline;
	readonly turns: readonly TurnSpanRow[];
	readonly tools: readonly ToolSpanRow[];
	readonly metrics: TraceMetrics;
	/** The first prompt, redacted and shortened. */
	readonly prompt: string | null;
	/** Werker: spans per step and per model. */
	readonly steps: readonly StepTotals[];
	readonly models: readonly ModelTotals[];
	/** The run's authoritative model total, from `run_usage`. */
	readonly usage_cost: number;
	readonly usage_tokens: number;
	readonly cost: CostParts;
	readonly services: readonly {
		readonly service: string;
		readonly calls: number;
		readonly cost: number | null;
	}[];
};

// Aggregates over a time range, in the shapes of my-pi's stats.

export type StatsTotals = {
	readonly runs: number;
	readonly turns: number;
	readonly tool_calls: number;
	readonly tool_errors: number;
	readonly input_tokens: number;
	readonly output_tokens: number;
	readonly cache_read_tokens: number;
	readonly cache_write_tokens: number;
	readonly cost_usd: number;
	/** Model turn durations; null when none was timed. */
	readonly provider_p50_ms: number | null;
	readonly provider_p95_ms: number | null;
};

/** One day (YYYY-MM-DD) in the viewer's time zone. */
export type DailyStats = {
	readonly day: string;
	readonly runs: number;
	readonly turns: number;
	readonly tool_calls: number;
	readonly tool_errors: number;
	readonly input_tokens: number;
	readonly output_tokens: number;
	readonly cache_read_tokens: number;
	readonly cache_write_tokens: number;
	readonly cost_usd: number;
};

export type ToolStats = {
	readonly name: string;
	readonly calls: number;
	readonly errors: number;
	readonly total_ms: number;
	readonly p50_ms: number;
	readonly p95_ms: number;
	readonly max_ms: number;
};

/** A run in the runs list, with its spans added up. */
export type RunStats = {
	readonly run_id: string;
	readonly instructions: string;
	readonly workflow_name: string | null;
	readonly agent_name: string | null;
	readonly model: string | null;
	readonly status: RunStatus;
	readonly last_ts: string;
	readonly turns: number;
	readonly tool_calls: number;
	readonly tool_errors: number;
	readonly input_tokens: number;
	readonly output_tokens: number;
	readonly cache_read_tokens: number;
	readonly cost_usd: number;
};

/** A failed tool call or model call, newest first. */
export type FailureRow = {
	readonly kind: 'tool' | 'model';
	readonly run_id: string;
	readonly instructions: string;
	readonly workflow_name: string | null;
	readonly agent_name: string | null;
	readonly ts: string;
	/** Tool name, or the model id for a model failure. */
	readonly name: string;
	/** The trace span to open. */
	readonly span_id: string;
	readonly error_text: string | null;
	readonly exit_code: number | null;
	readonly duration_ms: number | null;
};

export type ObservabilityOverview = {
	readonly since: string;
	readonly totals: StatsTotals;
	readonly daily: readonly DailyStats[];
	readonly tools: readonly ToolStats[];
	readonly runs: readonly RunStats[];
};

/** One row of a cost roll-up: an agent, a workflow or a factory. */
export type CostRollup = CostParts & {
	readonly id: string;
	readonly name: string;
	readonly runs: number;
	readonly turns: number;
	/**
	 * Times a person stepped in on its runs over the range: answers,
	 * stops and runs started again after a failure.
	 */
	readonly interventions: number;
	/**
	 * `interventions` over the runs they were counted on: all of a
	 * workflow's or factory's, and an agent's own. Null with no such
	 * run.
	 */
	readonly interventions_per_run: number | null;
};

export type CostRollups = {
	readonly agents: readonly CostRollup[];
	readonly workflows: readonly CostRollup[];
	readonly factories: readonly CostRollup[];
	readonly total: CostParts;
};

/** Ranges the observability views offer. */
export const observability_ranges = [
	{ key: '24h', days: 1 },
	{ key: '7d', days: 7 },
	{ key: '30d', days: 30 },
	{ key: '90d', days: 90 },
] as const;

export type ObservabilityRange =
	(typeof observability_ranges)[number]['key'];

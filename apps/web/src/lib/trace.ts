/**
 * Walking a run's trace, ported from my-pi's pi-observability
 * (`web/src/lib/trace.ts`).
 */
import type { TimelineSpan } from '@werkerai/domain';

export type TraceRow = {
	span: TimelineSpan;
	depth: number;
};

/** True when the span or anything under it failed. */
export function contains_failure(span: TimelineSpan): boolean {
	return span.error || span.children.some(contains_failure);
}

/** Failed spans in the order they appear on screen. */
export function failed_spans(
	spans: readonly TimelineSpan[],
): TimelineSpan[] {
	return spans.flatMap((span) => [
		...(span.error ? [span] : []),
		...failed_spans(span.children),
	]);
}

/**
 * The rows under one run, depth first. With `failures_only`, keeps a
 * span only when it or a descendant failed, so each failure keeps the
 * turn it happened in.
 */
export function trace_rows(
	run: TimelineSpan,
	failures_only = false,
): TraceRow[] {
	const rows: TraceRow[] = [];

	const visit = (span: TimelineSpan, depth: number) => {
		if (failures_only && !contains_failure(span)) return;
		rows.push({ span, depth });

		for (const child of span.children) visit(child, depth + 1);
	};

	for (const child of run.children) visit(child, 0);

	return rows;
}

/** What decides whether a step's rows are showing. */
export type OpenRuns = {
	/** Steps the reader opened or closed; these win. */
	readonly overrides: ReadonlyMap<string, boolean>;
	/** Expand all or collapse all, once chosen; null until then. */
	readonly all_open: boolean | null;
	/** Every step, latest first. */
	readonly runs: readonly TimelineSpan[];
	/** The step holding the selected span, if one is selected. */
	readonly selected_run_id: string | null;
};

/**
 * Whether a step is open. Left alone, the steps worth reading first
 * are: all when there are few, else the latest, those with failures,
 * and the selected span's step.
 */
export function is_open(run: TimelineSpan, state: OpenRuns): boolean {
	return (
		state.overrides.get(run.id) ??
		state.all_open ??
		(state.runs.length <= 3 ||
			run.id === state.runs[0]?.id ||
			run.id === state.selected_run_id ||
			contains_failure(run))
	);
}

/** The run that contains a span id, if any. */
export function run_of(
	runs: readonly TimelineSpan[],
	span_id: string,
): TimelineSpan | null {
	const has = (span: TimelineSpan): boolean =>
		span.id === span_id || span.children.some(has);

	return runs.find(has) ?? null;
}

export function find_span(
	spans: readonly TimelineSpan[],
	span_id: string,
): TimelineSpan | null {
	for (const span of spans) {
		if (span.id === span_id) return span;
		const found = find_span(span.children, span_id);

		if (found) return found;
	}

	return null;
}

/** Bar position inside a run, as percentages of the run's length. */
export function bar_position(span: TimelineSpan, run: TimelineSpan) {
	const length = Math.max(1, run.end_ms - run.start_ms);
	const left = ((span.start_ms - run.start_ms) / length) * 100;
	const width = ((span.end_ms - span.start_ms) / length) * 100;

	return {
		left: Math.min(100, Math.max(0, left)),
		width: Math.min(100 - Math.max(0, left), Math.max(0, width)),
	};
}

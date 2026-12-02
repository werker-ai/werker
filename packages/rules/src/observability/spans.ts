import type {
	ModelTotals,
	RunSpan,
	SpanTotals,
	StepTotals,
} from '@werkerai/domain';

const empty: SpanTotals = {
	turns: 0,
	tool_calls: 0,
	errors: 0,
	input_tokens: 0,
	output_tokens: 0,
	cache_read_tokens: 0,
	cache_write_tokens: 0,
	cost_usd: 0,
	model_ms: 0,
	tool_ms: 0,
};

/**
 * Spans added up. Tool time counts top-level calls only: a nested
 * call's time is already inside the call that made it.
 */
export function span_totals(spans: readonly RunSpan[]): SpanTotals {
	let totals = empty;

	for (const span of spans) {
		const turn = span.kind === 'turn';
		const top_tool = !turn && span.parent_tool_call_id === null;

		totals = {
			turns: totals.turns + (turn ? 1 : 0),
			tool_calls: totals.tool_calls + (turn ? 0 : 1),
			errors: totals.errors + (span.is_error ? 1 : 0),
			input_tokens: totals.input_tokens + span.input_tokens,
			output_tokens: totals.output_tokens + span.output_tokens,
			cache_read_tokens:
				totals.cache_read_tokens + span.cache_read_tokens,
			cache_write_tokens:
				totals.cache_write_tokens + span.cache_write_tokens,
			cost_usd: totals.cost_usd + span.cost_usd,
			model_ms:
				totals.model_ms + (turn ? (span.duration_ms ?? 0) : 0),
			tool_ms:
				totals.tool_ms + (top_tool ? (span.duration_ms ?? 0) : 0),
		};
	}

	return totals;
}

/**
 * Spans per step, in run order: generation first, then each step by
 * segment and position, then anything outside a step.
 */
export function step_totals(spans: readonly RunSpan[]): StepTotals[] {
	const groups = new Map<string, RunSpan[]>();

	for (const span of spans) {
		const key = `${span.conversation_kind}:${span.step_resume ?? ''}:${span.step_position ?? ''}`;
		const group = groups.get(key) ?? [];
		group.push(span);
		groups.set(key, group);
	}

	const order = (step: StepTotals) => [
		step.conversation_kind === 'generation' ? 0 : 1,
		step.step_resume ?? Number.MAX_SAFE_INTEGER,
		step.step_position ?? Number.MAX_SAFE_INTEGER,
	];

	return [...groups.values()]
		.map((group) => ({
			...span_totals(group),
			conversation_kind: group[0]!.conversation_kind,
			step_resume: group[0]!.step_resume,
			step_position: group[0]!.step_position,
		}))
		.sort((a, b) => {
			const [x, y] = [order(a), order(b)];

			return x[0]! - y[0]! || x[1]! - y[1]! || x[2]! - y[2]!;
		});
}

/** Model turns per model, most spent first. */
export function model_totals(
	spans: readonly RunSpan[],
): ModelTotals[] {
	const groups = new Map<string, RunSpan[]>();

	for (const span of spans) {
		if (span.kind !== 'turn' || !span.model) continue;
		const group = groups.get(span.model) ?? [];
		group.push(span);
		groups.set(span.model, group);
	}

	return [...groups.entries()]
		.map(([model, group]) => ({ model, ...span_totals(group) }))
		.sort((a, b) => b.cost_usd - a.cost_usd || b.turns - a.turns);
}

import type {
	RunSpan,
	ScoreEvidence,
	ScoreTurn,
	StepResult,
} from '@werkerai/domain';

/**
 * How much of a run the judge is shown. Every list and every text has
 * a limit, so the evidence stays small however long the run was: at
 * most about 33,000 characters as JSON.
 */
export const score_evidence_limits = {
	task: 2000,
	result: 3000,
	error: 500,
	steps: 8,
	step_task: 300,
	step_report: 600,
	step_reason: 200,
	worked_around: 3,
	worked_around_line: 150,
	failures: 8,
	failure_error: 300,
	repeated_calls: 5,
	repeated_input: 200,
	/** The same call this many times counts as repeated. */
	repeated_times: 3,
	final_answer: 1500,
	/** Successful tool calls shown, the latest first, and their output. */
	outputs: 6,
	output: 300,
	turn_message: 1500,
	turn_directive: 600,
	turn_replies: 5,
	turn_reply: 600,
} as const;

const limits = score_evidence_limits;

/** The text cut to `limit` characters, ending in an ellipsis when cut. */
function clip(text: string | null | undefined, limit: number) {
	const value = (text ?? '').trim();

	return value.length > limit
		? `${value.slice(0, limit - 1)}…`
		: value;
}

/**
 * The text cut to `limit` characters keeping its start and its end,
 * which is where a task's item or latest request is.
 */
export function clip_ends(text: string, limit: number) {
	const value = text.trim();

	if (value.length <= limit) return value;

	const tail = Math.floor((limit - 1) / 2);

	return `${value.slice(0, limit - 1 - tail)}…${value.slice(-tail)}`;
}

/** What the evidence is built from: only what is stored about a run. */
export type ScoreEvidenceInput = {
	readonly run: {
		readonly instructions: string;
		readonly status: 'done' | 'failed';
		readonly result: string | null;
		readonly error: string | null;
	};
	/** The run's workflow steps, in order; empty without a workflow. */
	readonly step_tasks: readonly {
		readonly name: string;
		readonly instructions: string;
	}[];
	/**
	 * Every step report. `account` is optional so a report read before
	 * step accounts existed still fits.
	 */
	readonly step_results: readonly (Pick<
		StepResult,
		'position' | 'resume' | 'name' | 'status' | 'summary' | 'reason'
	> & {
		readonly account?: {
			readonly worked_around?: readonly string[];
		} | null;
	})[];
	readonly spans: readonly RunSpan[];
	/** What a room turn was asked; null or absent for any other run. */
	readonly turn?: ScoreTurn | null;
	/**
	 * The definition's `include_trace`: also each step's report and the
	 * span digest. Off, the request and how the run ended only, as
	 * unrelated fields lower a classifier's accuracy.
	 */
	readonly include_trace?: boolean;
};

/** Each step's latest report (a resumed step reports again), in order. */
function evidence_steps({
	step_tasks,
	step_results,
	turn,
}: ScoreEvidenceInput): ScoreEvidence['steps'] {
	const latest = new Map<
		number,
		ScoreEvidenceInput['step_results'][number]
	>();

	for (const report of step_results) {
		const seen = latest.get(report.position);

		if (!seen || report.resume >= seen.resume)
			latest.set(report.position, report);
	}

	return [...latest.values()]
		.sort((a, b) => a.position - b.position)
		.slice(0, limits.steps)
		.map((report) => ({
			name: clip(report.name, 100),
			// A room turn's one step has the room's messages as its task.
			task: turn
				? ''
				: clip(
						step_tasks[report.position]?.instructions,
						limits.step_task,
					),
			status: report.status,
			report: clip(report.summary, limits.step_report),
			reason: clip(report.reason, limits.step_reason),
			worked_around: (report.account?.worked_around ?? [])
				.slice(0, limits.worked_around)
				.map((line) => clip(line, limits.worked_around_line)),
		}));
}

/** The same tool called with the same input, three times or more. */
function repeated_calls(tools: readonly RunSpan[]) {
	const counts = new Map<
		string,
		{ tool: string; input: string; times: number }
	>();

	for (const span of tools) {
		if (!span.tool_name || !span.input_summary) continue;

		const key = `${span.tool_name}\n${span.input_summary}`;

		const seen = counts.get(key) ?? {
			tool: span.tool_name,
			input: clip(span.input_summary, limits.repeated_input),
			times: 0,
		};

		counts.set(key, { ...seen, times: seen.times + 1 });
	}

	return [...counts.values()]
		.filter((call) => call.times >= limits.repeated_times)
		.sort((a, b) => b.times - a.times)
		.slice(0, limits.repeated_calls);
}

/** The digest of a run's spans: counts, failures, repeats, last answer. */
function evidence_trace(
	spans: readonly RunSpan[],
): ScoreEvidence['trace'] {
	const ordered = [...spans].sort(
		(a, b) =>
			a.started_at.localeCompare(b.started_at) || a.seq - b.seq,
	);

	const turns = ordered.filter((span) => span.kind === 'turn');
	const tools = ordered.filter((span) => span.kind === 'tool');
	const failed = tools.filter((span) => span.is_error);

	// Creating the work is not the work: prefer the last answer outside it.
	const answers = turns.filter((span) => span.output_summary?.trim());

	const last =
		answers.findLast(
			(span) => span.conversation_kind !== 'generation',
		) ?? answers.at(-1);

	return {
		turns: turns.length,
		tool_calls: tools.length,
		failed_tool_calls: failed.length,
		failures: failed.slice(0, limits.failures).map((span) => ({
			tool: span.tool_name ?? 'tool',
			error: clip(
				span.error_text ?? span.output_summary,
				limits.failure_error,
			),
			exit_code: span.exit_code,
			step:
				span.step_position === null ? null : span.step_position + 1,
		})),
		repeated_calls: repeated_calls(tools),
		outputs: tools
			.filter((span) => !span.is_error && span.output_summary?.trim())
			.slice(-limits.outputs)
			.reverse()
			.map((span) => ({
				tool: span.tool_name ?? 'tool',
				output: clip(span.output_summary, limits.output),
			})),
		final_answer: clip(last?.output_summary, limits.final_answer),
	};
}

/** A room turn's request, each text and list within its limit. */
function evidence_turn(turn: ScoreTurn): ScoreTurn {
	return {
		message: {
			from: clip(turn.message.from, 100),
			content: clip_ends(turn.message.content, limits.turn_message),
		},
		directive: clip(turn.directive, limits.turn_directive),
		replies: turn.replies
			.slice(0, limits.turn_replies)
			.map((reply) => ({
				from: clip(reply.from, 100),
				reply: clip(reply.reply, limits.turn_reply),
			})),
	};
}

/**
 * What the judge sees about a run: the task (for a room turn, what
 * the turn was asked) and how it ended; with `include_trace`, also
 * each step's report and a digest of its spans. Bounded by `score_evidence_limits`. Not redacted here: the worker redacts every
 * text before it is sent (packages/runtime/src/scores/judge.ts).
 */
export function score_evidence(
	input: ScoreEvidenceInput,
): ScoreEvidence {
	const { run, turn } = input;

	const request: ScoreEvidence = {
		// A room turn's instructions are the room's messages, its
		// request last: `turn` says what it was asked instead.
		task: turn ? '' : clip_ends(run.instructions, limits.task),
		status: run.status,
		result: clip(run.result, limits.result),
		error: clip(run.error, limits.error),
	};

	const asked = turn
		? { ...request, turn: evidence_turn(turn) }
		: request;

	if (input.include_trace === false) return asked;

	return {
		...asked,
		steps: evidence_steps(input),
		trace: evidence_trace(input.spans),
	};
}

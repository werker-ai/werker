import type { RunSpan } from '@werkerai/domain';
import { expect, test } from 'vitest';
import {
	score_evidence_limits as limits,
	score_evidence,
	type ScoreEvidenceInput,
} from './score-evidence.ts';

/** The evidence with what the run did, as with `include_trace` on. */
function full(value: ScoreEvidenceInput) {
	const evidence = score_evidence(value);

	if (!evidence.steps || !evidence.trace)
		throw new Error('expected the trace');

	return {
		...evidence,
		steps: evidence.steps,
		trace: evidence.trace,
	};
}

let made = 0;

const span = (change: Partial<RunSpan>): RunSpan => {
	made++;

	return {
		span_key: `span:${made}`,
		conversation_id: '7',
		conversation_kind: 'step',
		step_resume: 0,
		step_position: 0,
		seq: made,
		turn_index: 0,
		kind: 'tool',
		started_at: new Date(
			1_700_000_000_000 + made * 1000,
		).toISOString(),
		duration_ms: 100,
		model: null,
		response_model: null,
		input_tokens: 0,
		output_tokens: 0,
		cache_read_tokens: 0,
		cache_write_tokens: 0,
		cost_usd: 0,
		stop_reason: null,
		tool_name: 'shell',
		tool_call_id: `call-${made}`,
		parent_tool_call_id: null,
		turn_key: null,
		is_error: false,
		error_text: null,
		exit_code: null,
		input_summary: null,
		output_summary: null,
		...change,
	};
};

const turn = (output: string, change: Partial<RunSpan> = {}) =>
	span({
		kind: 'turn',
		tool_name: null,
		tool_call_id: null,
		model: 'openai/gpt',
		output_summary: output,
		...change,
	});

const input = (
	change: Partial<ScoreEvidenceInput> = {},
): ScoreEvidenceInput => ({
	run: {
		instructions: 'Count the files.',
		status: 'done',
		result: 'There are 3 files.',
		error: null,
	},
	step_tasks: [{ name: 'Count', instructions: 'Count them.' }],
	step_results: [],
	spans: [],
	...change,
});

test('the evidence holds the task, how it ended and each step’s report', () => {
	const evidence = full(
		input({
			step_results: [
				{
					position: 0,
					resume: 0,
					name: 'Count',
					status: 'done',
					summary: 'Counted 3 files.',
					reason: null,
					account: {
						worked_around: ['ls failed; used find instead.'],
					},
				},
			],
		}),
	);

	expect(evidence).toMatchObject({
		task: 'Count the files.',
		status: 'done',
		result: 'There are 3 files.',
		error: '',
		steps: [
			{
				name: 'Count',
				task: 'Count them.',
				status: 'done',
				report: 'Counted 3 files.',
				reason: '',
				worked_around: ['ls failed; used find instead.'],
			},
		],
	});
});

test('a step reported again after a resume is shown once, as it last was', () => {
	const report = {
		position: 0,
		name: 'Count',
		reason: null,
	} as const;

	const { steps } = full(
		input({
			step_results: [
				{ ...report, resume: 1, status: 'done', summary: 'Done.' },
				{
					...report,
					resume: 0,
					status: 'needs_input',
					summary: 'Which folder?',
				},
			],
		}),
	);

	expect(steps).toHaveLength(1);
	expect(steps[0]).toMatchObject({ status: 'done', report: 'Done.' });
	// A report from before step accounts existed has none.
	expect(steps[0]?.worked_around).toEqual([]);
});

test('the trace digest counts calls and names the failed ones', () => {
	const { trace } = full(
		input({
			spans: [
				turn('Looking.'),
				span({
					is_error: true,
					error_text: 'ls: no such directory',
					exit_code: 2,
					step_position: 1,
				}),
				span({ tool_name: 'code_mode' }),
				turn('There are 3 files.'),
			],
		}),
	);

	expect(trace).toMatchObject({
		turns: 2,
		tool_calls: 2,
		failed_tool_calls: 1,
		failures: [
			{
				tool: 'shell',
				error: 'ls: no such directory',
				exit_code: 2,
				step: 2,
			},
		],
		final_answer: 'There are 3 files.',
	});
});

test('the same call three times or more is a repeated call', () => {
	const call = () => span({ input_summary: 'ls /work' });

	const { trace } = full(
		input({
			spans: [
				call(),
				call(),
				call(),
				call(),
				span({ input_summary: 'pwd' }),
				span({ input_summary: 'pwd' }),
			],
		}),
	);

	expect(trace.repeated_calls).toEqual([
		{ tool: 'shell', input: 'ls /work', times: 4 },
	]);
});

test('the final answer is the last one outside creating the work', () => {
	const { trace } = full(
		input({
			spans: [
				turn('The work is done.'),
				turn('Saved a workflow.', {
					conversation_kind: 'generation',
				}),
			],
		}),
	);

	expect(trace.final_answer).toBe('The work is done.');
});

test('however long the run, the evidence stays within its limits', () => {
	const long = 'x'.repeat(50_000);

	const evidence = full({
		run: {
			instructions: long,
			status: 'failed',
			result: long,
			error: long,
		},
		step_tasks: Array.from({ length: 40 }, () => ({
			name: long,
			instructions: long,
		})),
		step_results: Array.from({ length: 40 }, (_, position) => ({
			position,
			resume: 0,
			name: long,
			status: 'done' as const,
			summary: long,
			reason: long,
			account: { worked_around: Array<string>(30).fill(long) },
		})),
		spans: [
			...Array.from({ length: 300 }, (_, index) =>
				span({
					is_error: true,
					error_text: long,
					input_summary: `${index % 20} ${long}`,
				}),
			),
			...Array.from({ length: 20 }, () =>
				span({ output_summary: long }),
			),
			turn(long),
		],
	});

	expect(evidence.task).toHaveLength(limits.task);
	expect(evidence.task).toContain('…');
	expect(evidence.result).toHaveLength(limits.result);
	expect(evidence.error).toHaveLength(limits.error);
	expect(evidence.steps).toHaveLength(limits.steps);
	expect(evidence.steps[0]?.report).toHaveLength(limits.step_report);
	expect(evidence.steps[0]?.worked_around).toHaveLength(
		limits.worked_around,
	);
	expect(evidence.trace.failed_tool_calls).toBe(300);
	expect(evidence.trace.failures).toHaveLength(limits.failures);
	expect(evidence.trace.repeated_calls).toHaveLength(
		limits.repeated_calls,
	);
	expect(evidence.trace.outputs).toHaveLength(limits.outputs);
	expect(evidence.trace.outputs[0]?.output).toHaveLength(
		limits.output,
	);
	expect(evidence.trace.final_answer).toHaveLength(
		limits.final_answer,
	);
	// The whole of it, as the judge is sent it.
	expect(JSON.stringify(evidence).length).toBeLessThan(33_000);
});

test('a long task keeps its start and its end, where an item or request is', () => {
	const { task } = full(
		input({
			run: {
				instructions: `Review each file.${'.'.repeat(5000)}Do this for one item: a.ts`,
				status: 'done',
				result: null,
				error: null,
			},
		}),
	);

	expect(task).toHaveLength(limits.task);
	expect(task.startsWith('Review each file.')).toBe(true);
	expect(task.endsWith('Do this for one item: a.ts')).toBe(true);
});

test('the judge sees the successful calls, the latest first', () => {
	const { trace } = full(
		input({
			spans: [
				span({ tool_name: 'shell', output_summary: '3 files' }),
				span({ is_error: true, error_text: 'denied' }),
				span({ tool_name: 'classify', output_summary: 'yes' }),
			],
		}),
	);

	expect(trace.outputs).toEqual([
		{ tool: 'classify', output: 'yes' },
		{ tool: 'shell', output: '3 files' },
	]);
});

test('a room turn is judged on what it was asked, not the room history', () => {
	const long = 'x'.repeat(50_000);

	const evidence = full(
		input({
			run: {
				instructions: `Room messages so far: ${long}`,
				status: 'done',
				result: 'Done.',
				error: null,
			},
			step_tasks: [{ name: 'Lead', instructions: long }],
			step_results: [
				{
					position: 0,
					resume: 0,
					name: 'Lead',
					status: 'done',
					summary: 'Done.',
					reason: null,
				},
			],
			turn: {
				message: { from: 'User', content: `${long}Ship it.` },
				directive: long,
				replies: Array.from({ length: 9 }, () => ({
					from: 'Builder',
					reply: long,
				})),
			},
		}),
	);

	expect(evidence.task).toBe('');
	expect(evidence.steps[0]?.task).toBe('');
	expect(evidence.turn?.message.content).toHaveLength(
		limits.turn_message,
	);
	expect(evidence.turn?.message.content.endsWith('Ship it.')).toBe(
		true,
	);
	expect(evidence.turn?.directive).toHaveLength(
		limits.turn_directive,
	);
	expect(evidence.turn?.replies).toHaveLength(limits.turn_replies);
	expect(evidence.turn?.replies[0]?.reply).toHaveLength(
		limits.turn_reply,
	);
});

test('without include_trace the judge sees only the request and how it ended', () => {
	const evidence = score_evidence({
		...input({ spans: [span({ output_summary: '3 files' })] }),
		include_trace: false,
	});

	expect(evidence).toEqual({
		task: 'Count the files.',
		status: 'done',
		result: 'There are 3 files.',
		error: '',
	});
});

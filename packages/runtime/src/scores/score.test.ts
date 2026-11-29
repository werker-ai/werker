import type { ScoreJob } from '@werkerai/db';
import type {
	JsonValue,
	RunSpan,
	ScoreTurn,
	ScoreVerdict,
} from '@werkerai/domain';
import { expect, test, vi } from 'vitest';
import { classify_judge, type Judge } from './judge.ts';
import { queue_run_scores, type ScoreQueue } from './queue.ts';
import { score_claimed, type ScoreStore } from './score.ts';

const job: ScoreJob = {
	question: 'Did the run do what was asked?',
	builtin: null,
	include_trace: true,
	instructions: 'Count the files.',
	status: 'done',
	result: 'There are 3 files.',
	error: null,
	steps: [{ name: 'Count', instructions: 'Count them.' }],
};

const failed_call = {
	span_key: 'tool:a',
	conversation_id: '7',
	conversation_kind: 'step',
	step_resume: 0,
	step_position: 0,
	seq: 0,
	turn_index: 0,
	kind: 'tool',
	started_at: '2026-11-24T10:00:00.000Z',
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
	tool_call_id: 'a',
	parent_tool_call_id: null,
	turn_key: null,
	is_error: true,
	error_text:
		'curl failed with Authorization: Bearer abcdef1234567890',
	exit_code: 1,
	input_summary: null,
	output_summary: null,
} satisfies RunSpan;

/** A store over one queued job that keeps the verdict it is given. */
function memory_store(
	queued: ScoreJob | undefined = job,
	turn: ScoreTurn | null = null,
) {
	const saved: { question: string; verdict: ScoreVerdict }[] = [];

	const store: ScoreStore = {
		job: async () => (saved.length ? undefined : queued),
		step_results: async () => [
			{
				position: 0,
				resume: 0,
				name: 'Count',
				status: 'done',
				summary: 'Counted 3 files.',
				reason: null,
				account: {
					checked: [],
					assumed: [],
					worked_around: ['ls failed; used find.'],
				},
			},
		],
		spans: async () => [failed_call],
		turn: async () => turn,
		save: async (question, verdict) => {
			saved.push({ question, verdict });

			return true;
		},
	};

	return { store, saved };
}

const pass: ScoreVerdict = {
	status: 'pass',
	reason: 'The result does what the task asked. (90% yes)',
	judge: 'stub',
	input_tokens: 120,
	output_tokens: 3,
	cost_usd: 0.0004,
};

test('a claimed score is judged on the stored evidence and the verdict stored', async () => {
	const { store, saved } = memory_store();
	const judge = vi.fn<Judge>(async () => pass);

	const verdict = await score_claimed(store, async () => ({ judge }));

	expect(verdict).toEqual(pass);
	expect(saved).toEqual([{ question: job.question, verdict: pass }]);
	expect(judge).toHaveBeenCalledOnce();

	const [question, evidence] = judge.mock.calls[0]!;

	expect(question).toBe(job.question);
	expect(evidence).toMatchObject({
		task: 'Count the files.',
		status: 'done',
		result: 'There are 3 files.',
		steps: [
			{
				task: 'Count them.',
				report: 'Counted 3 files.',
				worked_around: ['ls failed; used find.'],
			},
		],
		trace: { tool_calls: 1, failed_tool_calls: 1 },
	});
});

test('a score that is no longer queued is not judged twice', async () => {
	const { store, saved } = memory_store();
	const judge = vi.fn<Judge>(async () => pass);
	const source = async () => ({ judge });

	await score_claimed(store, source);

	expect(await score_claimed(store, source)).toBeNull();
	expect(judge).toHaveBeenCalledOnce();
	expect(saved).toHaveLength(1);
});

test('a verdict another worker stored first is not reported as this one’s', async () => {
	const { store } = memory_store();

	const verdict = await score_claimed(
		{ ...store, save: async () => false },
		async () => ({ judge: async () => pass }),
	);

	expect(verdict).toBeNull();
});

test('without a judge the score says so and nothing throws', async () => {
	const { store, saved } = memory_store();

	const verdict = await score_claimed(store, async () => ({
		unavailable: 'Not scored: no judge available.',
	}));

	expect(verdict).toEqual({
		status: 'not_scored',
		reason: 'Not scored: no judge available.',
		judge: null,
		input_tokens: null,
		output_tokens: null,
		cost_usd: null,
	});
	expect(saved).toHaveLength(1);
});

test('a judge that fails or never answers leaves the score not scored', async () => {
	const failing = memory_store();

	const failed = await score_claimed(failing.store, async () => ({
		judge: async () => {
			throw new Error(
				'429 from provider, api_key=sk-abcdefghijklmnopqrstuvwx',
			);
		},
	}));

	expect(failed?.status).toBe('not_scored');
	expect(failed?.reason).toMatch(/the judge failed \(429/);
	expect(failed?.reason).not.toContain('sk-abcdefghijklmnopqrstuvwx');

	const silent = await score_claimed(
		memory_store().store,
		async () => ({
			judge: () => new Promise<ScoreVerdict>(() => {}),
		}),
		20,
	);

	expect(silent?.reason).toMatch(/no answer in/);

	const lookup = await score_claimed(
		memory_store().store,
		async () => {
			throw new Error('database is down');
		},
	);

	expect(lookup?.reason).toMatch(/database is down/);
});

test('a run that is no longer finished is not judged', async () => {
	const { store } = memory_store({ ...job, status: 'queued' });
	const judge = vi.fn<Judge>(async () => pass);

	const verdict = await score_claimed(store, async () => ({ judge }));

	expect(verdict?.status).toBe('not_scored');
	expect(judge).not.toHaveBeenCalled();
});

test('the classify judge redacts the evidence and reports what it spent', async () => {
	const call = vi.fn(async () => ({
		answers: {
			verdict: { type: 'bool', probability: 0.2 },
			reason_if_yes: { type: 'choice', choice: 'no_problems' },
			reason_if_no: {
				type: 'choice',
				choice: 'problem_worked_around',
			},
		},
		model: 'openai/judge-model',
		usage: { input_tokens: 800, output_tokens: 6, cost_usd: 0.0012 },
	}));

	const { store, saved } = memory_store();

	await score_claimed(store, async () => ({
		judge: classify_judge(call),
	}));

	expect(saved[0]?.verdict).toMatchObject({
		status: 'fail',
		judge: 'classify@1 openai/judge-model',
		input_tokens: 800,
		output_tokens: 6,
		cost_usd: 0.0012,
	});
	expect(saved[0]?.verdict.reason).toBe(
		'A tool failed, access was missing or instructions were wrong, and the run carried on without reporting it. (20% yes)',
	);

	const sent = JSON.stringify(call.mock.calls);

	expect(sent).toContain('Did the run do what was asked?');
	expect(sent).toContain('[REDACTED]');
	expect(sent).not.toContain('abcdef1234567890');
});

test('a room turn is judged on what it was asked', async () => {
	const judge = vi.fn<Judge>(async () => pass);

	const { store } = memory_store(job, {
		message: { from: 'User', content: 'Ship the fix.' },
		directive: 'Reply to it.',
		replies: [{ from: 'Builder', reply: 'Shipped.' }],
	});

	await score_claimed(store, async () => ({ judge }));

	expect(judge.mock.calls[0]?.[1]).toMatchObject({
		task: '',
		turn: {
			message: { content: 'Ship the fix.' },
			replies: [{ from: 'Builder', reply: 'Shipped.' }],
		},
	});
});

test('the classify judge tells the classifier when it judges a room turn', async () => {
	const call = vi.fn(async () => ({
		answers: { verdict: { type: 'bool', probability: 0.9 } },
		model: 'typesafe/jev-latest',
		usage: null,
	}));

	const { store } = memory_store(job, {
		message: { from: 'User', content: '@all say hi' },
		directive: 'Reply to it.',
		replies: [],
	});

	await score_claimed(store, async () => ({
		judge: classify_judge(call),
	}));

	expect(JSON.stringify(call.mock.calls)).toContain(
		'one turn of a member in a team room',
	);
});

test('a failed run fails "Did what was asked" without asking the judge', async () => {
	const judge = vi.fn<Judge>(async () => pass);

	const { store, saved } = memory_store({
		...job,
		builtin: 'did_what_was_asked',
		status: 'failed',
	});

	await score_claimed(store, async () => ({ judge }));

	expect(judge).not.toHaveBeenCalled();
	expect(saved[0]?.verdict).toMatchObject({
		status: 'fail',
		judge: 'the run status',
		cost_usd: null,
	});
});

test('without include_trace the judge gets no steps or trace', async () => {
	const judge = vi.fn<Judge>(async () => pass);
	const { store } = memory_store({ ...job, include_trace: false });

	await score_claimed(store, async () => ({ judge }));

	const evidence = judge.mock.calls[0]?.[1];

	expect(evidence?.result).toBe('There are 3 files.');
	expect(evidence).not.toHaveProperty('steps');
	expect(evidence).not.toHaveProperty('trace');
});

test('a classifier answer without a usable verdict is not scored, never a fail', async () => {
	const unusable: JsonValue[] = [
		{},
		{ verdict: null },
		{ verdict: {} },
		{ verdict: { probability: '0.9' } },
		{ verdict: { probability: 1.4 } },
		'yes',
	];

	for (const answers of unusable) {
		const judge = classify_judge(async () => ({
			answers,
			model: 'openai/judge-model',
			usage: null,
		}));

		const { store } = memory_store();

		expect(
			await score_claimed(store, async () => ({ judge })),
		).toMatchObject({
			status: 'not_scored',
			reason: 'Not scored: the judge gave no usable verdict.',
			judge: 'classify@1 openai/judge-model',
			cost_usd: null,
		});
	}
});

test('a reason of an unexpected shape still leaves a verdict', async () => {
	const judge = classify_judge(async () => ({
		answers: { verdict: { probability: 0.8 }, reason: 'because' },
		model: 'openai/judge-model',
		usage: null,
	}));

	const { store } = memory_store();

	expect(
		await score_claimed(store, async () => ({ judge })),
	).toMatchObject({
		status: 'pass',
		reason: 'The judge gave no reason. (80% yes)',
	});
});

const run_id = '00000000-0000-4000-8000-000000000001';

const definitions = [
	{ id: '00000000-0000-4000-8000-00000000000a', sample_percent: 100 },
	{ id: '00000000-0000-4000-8000-00000000000b', sample_percent: 0 },
];

test('a finished run is queued for the definitions whose sample takes it', async () => {
	const inserted: string[][] = [];

	const queue: ScoreQueue = {
		applicable: async () => definitions,
		insert: async (ids) => {
			inserted.push([...ids]);

			return ids.length;
		},
	};

	expect(await queue_run_scores(run_id, queue)).toBe(1);
	// A retried run makes the same choice.
	expect(await queue_run_scores(run_id, queue)).toBe(1);
	expect(inserted).toEqual([
		[definitions[0]!.id],
		[definitions[0]!.id],
	]);
});

test('a run no definition samples queues nothing', async () => {
	const insert = vi.fn(async () => 0);

	expect(
		await queue_run_scores(run_id, {
			applicable: async () => [definitions[1]!],
			insert,
		}),
	).toBe(0);
	expect(insert).not.toHaveBeenCalled();
});

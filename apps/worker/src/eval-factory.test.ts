import type { FactoryMessage } from '@werkerai/core';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
	factory_eval_cases,
	type FactoryEvalPhase,
} from './eval-factory-cases.ts';
import {
	evaluate_factory_phase,
	stop_factory_eval,
	type FactoryEvalRuntime,
} from './eval-factory-runner.ts';

type Run = NonNullable<
	Awaited<ReturnType<FactoryEvalRuntime['run']>>
>;

type Stage = { messages: FactoryMessage[]; runs: Run[] };

function run(
	id: string,
	agent_id: string,
	status: Run['status'] = 'done',
	result = 'RESULT=391',
): Run {
	return {
		id,
		agent_id,
		status,
		result,
		error: null,
		needs: null,
		resumes: 0,
	};
}

function message(
	id: string,
	run_id: string,
	author_agent_id: string | null,
	recipient_agent_id: string | null,
	content = '',
	source_run_id: string | null = null,
): FactoryMessage {
	return {
		id,
		thread_id: 'thread',
		author: author_agent_id ? 'agent' : 'user',
		author_agent_id,
		recipient_agent_id,
		content,
		run_id,
		source_run_id,
		terminal_status: null,
		artifacts: [],
		created_at: '2026-01-01T00:00:00Z',
	};
}

const initial = [
	message('request', 'root', null, 'lead'),
	message('initial-reply', 'root', 'lead', null, 'Delegated'),
	message('delegation', 'specialist', 'lead', 'member'),
];

function complete(result = 'RESULT=391'): Stage {
	return {
		messages: [
			...initial,
			message(
				'followup-request',
				'followup',
				'member',
				'lead',
				result,
				'specialist',
			),
			message('final-reply', 'followup', 'lead', null, result),
		],
		runs: [
			run('root', 'lead'),
			run('specialist', 'member', 'done', result),
			run('followup', 'lead', 'done', result),
		],
	};
}

function question(needs: string, resumes: number): Stage {
	return {
		messages: initial,
		runs: [
			run('root', 'lead'),
			{
				...run('specialist', 'member', 'needs_input', ''),
				needs,
				resumes,
			},
		],
	};
}

function fixture(stages: Stage[]) {
	let index = -1;
	let current = stages[0]!;

	const answered: { id: string; answer: string; resumes: number }[] =
		[];

	const cancelled: string[] = [];

	const runtime: FactoryEvalRuntime = {
		async thread() {
			current = stages[Math.min(++index, stages.length - 1)]!;

			return { messages: current.messages };
		},
		async run(id) {
			return current.runs.find((item) => item.id === id);
		},
		async decisions() {
			return current.runs
				.filter((item) => item.status === 'needs_input')
				.map((item) => ({
					id: item.id,
					resumes: item.resumes,
					factory_id: 'factory',
					thread_id: 'thread',
				}));
		},
		async answer(id, answer, resumes) {
			answered.push({ id, answer, resumes });

			return true;
		},
		async cancel(id) {
			cancelled.push(id);

			return true;
		},
	};

	return { runtime, answered, cancelled };
}

const options = {
	factory_id: 'factory',
	thread_id: 'thread',
	root_run_id: 'root',
	lead_id: 'lead',
	member_id: 'member',
	prior_message_ids: [],
	timeout_ms: 1000,
	poll_ms: 0,
};

const cases = factory_eval_cases('nonce');
const calculation = cases[0]!.phases[0]!;
const qa = cases[1]!.phases[0]!;

function evaluate(
	runtime: FactoryEvalRuntime,
	phase: FactoryEvalPhase = calculation,
) {
	return evaluate_factory_phase(runtime, phase, options);
}

await test('requires real specialist and follow-up run identities and a published result', async () => {
	const { runtime } = fixture([complete()]);
	const result = await evaluate(runtime);
	assert.equal(result.pass, true);
	assert.equal(result.checks.lead_followup, true);
	assert.deepEqual(
		result.runs.map((item) => item.id),
		['root', 'specialist', 'followup'],
	);
});

await test('answers separate specialist pauses through the inbox with their observed generation', async () => {
	const first = question('What is the project code?', 0);

	const { runtime, answered } = fixture([
		first,
		first,
		question('What is the delivery code?', 1),
		complete(qa.expected),
	]);

	const result = await evaluate(runtime, qa);
	assert.equal(result.pass, true);
	assert.deepEqual(answered, [
		{ id: 'specialist', answer: 'cedar-nonce', resumes: 0 },
		{ id: 'specialist', answer: 'heron-nonce', resumes: 1 },
	]);
});

await test('fails when the first answer is lost from the specialist/final result', async () => {
	const { runtime } = fixture([
		question('project code?', 0),
		question('delivery code?', 1),
		complete('RESULT=heron-nonce'),
	]);

	const result = await evaluate(runtime, qa);
	assert.equal(result.pass, false);
	assert.equal(result.checks.specialist_result, false);
});

await test('correct text from an initial lead reply is not delegation', async () => {
	const { runtime } = fixture([
		{
			messages: [
				message('request', 'root', null, 'lead'),
				message('reply', 'root', 'lead', null, calculation.expected),
			],
			runs: [run('root', 'lead')],
		},
	]);

	const result = await evaluate_factory_phase(runtime, calculation, {
		...options,
		timeout_ms: 10,
	});

	assert.equal(result.pass, false);
	assert.match(result.error!, /Timed out/);
});

await test('questions from the lead do not count as specialist Q&A', async () => {
	const { runtime, answered } = fixture([
		{
			messages: [initial[0]!],
			runs: [
				{
					...run('root', 'lead', 'needs_input'),
					needs: 'project code?',
				},
			],
		},
	]);

	assert.equal((await evaluate(runtime, qa)).pass, false);
	assert.equal(answered.length, 0);
});

await test('combined questions and a missing inbox entry fail without answering', async () => {
	const combined = fixture([
		question('project code and delivery code?', 0),
	]);

	assert.match(
		(await evaluate(combined.runtime, qa)).error!,
		/combined/,
	);
	assert.equal(combined.answered.length, 0);
	const missing = fixture([question('project code?', 0)]);
	missing.runtime.decisions = async () => [];
	assert.match(
		(await evaluate(missing.runtime, qa)).error!,
		/decision inbox/,
	);
	assert.equal(missing.answered.length, 0);
});

await test('a stale/rejected answer is a failure rather than an observed answer', async () => {
	const { runtime } = fixture([question('project code?', 0)]);
	runtime.answer = async () => false;
	const result = await evaluate(runtime, qa);
	assert.match(result.error!, /rejected/);
	assert.equal(result.answers.length, 0);
});

await test('duplicate delegation, failed runs and wrong final results fail', async () => {
	const duplicate = complete();
	duplicate.messages.push({ ...initial[2]!, id: 'duplicate' });
	assert.match(
		(await evaluate(fixture([duplicate]).runtime)).error!,
		/Duplicate/,
	);
	const failed = complete();
	failed.runs[1] = {
		...failed.runs[1]!,
		status: 'failed',
		error: 'provider failure',
	};
	assert.match(
		(await evaluate(fixture([failed]).runtime)).error!,
		/provider failure/,
	);
	const wrong = complete();
	wrong.runs[2] = { ...wrong.runs[2]!, result: 'RESULT=392' };
	assert.equal(
		(await evaluate(fixture([wrong]).runtime)).checks.final_result,
		false,
	);
});

await test('requires both Q&A pauses even if the model guesses the expected result', async () => {
	const result = await evaluate(
		fixture([complete(qa.expected)]).runtime,
		qa,
	);

	assert.equal(result.pass, false);
	assert.equal(result.checks.questions_answered, false);
});

await test('recall prompt does not leak its answer and old replies cannot satisfy a new phase', async () => {
	const recall = cases[2]!.phases[1]!;
	assert.equal(recall.prompt.includes('orchid-nonce'), false);
	assert.ok(cases[2]!.phases[0]!.prompt.includes('orchid-nonce'));
	assert.ok(
		qa.answers.every((answer) => !qa.prompt.includes(answer.answer)),
	);
	const old = complete(recall.expected);

	const { runtime } = fixture([
		{
			messages: [
				...old.messages,
				message('new-request', 'new-root', null, 'lead'),
			],
			runs: [...old.runs, run('new-root', 'lead')],
		},
	]);

	const result = await evaluate_factory_phase(runtime, recall, {
		...options,
		root_run_id: 'new-root',
		prior_message_ids: old.messages.map((item) => item.id),
		timeout_ms: 10,
	});

	assert.equal(result.pass, false);
});

await test('cleanup stops newly queued follow-ups but leaves completed runs alone', async () => {
	const first = question('project code?', 0);
	const second = complete();
	second.runs[1] = { ...second.runs[1]!, status: 'cancelled' };
	second.runs[2] = { ...second.runs[2]!, status: 'queued' };

	const third = {
		...second,
		runs: second.runs.map((item) => ({
			...item,
			status: 'cancelled' as const,
		})),
	};

	const { runtime, cancelled } = fixture([first, second, third]);
	await stop_factory_eval(runtime);
	assert.deepEqual(cancelled, ['specialist', 'followup']);
});

await test('cleanup reports failure if work keeps running', async () => {
	const { runtime } = fixture([question('project code?', 0)]);
	await assert.rejects(
		stop_factory_eval(runtime),
		/could not confirm/,
	);
});

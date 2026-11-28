import type { FactoryMessage, FactoryTurn } from '@werkerai/domain';
import { expect, test, vi } from 'vitest';
import {
	factory_eval_cases,
	type FactoryEvalPhase,
} from './cases.ts';
import {
	evaluate_factory_phase,
	stop_factory_eval,
	type FactoryEvalRuntime,
} from './runner.ts';

const members = { lead: 'lead', first: 'ada', second: 'bo' };

type Run = NonNullable<
	Awaited<ReturnType<FactoryEvalRuntime['run']>>
>;

const message = (
	id: string,
	author_agent_id: string | null,
	recipients: string[],
	content: string,
	run_id: string | null,
): FactoryMessage => ({
	id,
	thread_id: 'thread',
	author: author_agent_id ? 'agent' : 'user',
	author_agent_id,
	recipients,
	content,
	run_id,
	artifacts: [],
	opened_room: null,
	created_at: '2026-01-01T00:00:00Z',
});

const turn = (
	run_id: string,
	agent_id: string,
	message_id: string,
	parent_run_id: string | null = null,
	status: FactoryTurn['status'] = 'done',
	listening = false,
): FactoryTurn => ({
	run_id,
	agent_id,
	message_id,
	parent_run_id,
	continues_run_id: null,
	listening,
	status,
	started_at: null,
	needs: null,
	resumes: 0,
});

const run = (
	id: string,
	agent_id: string,
	result: string | null,
	extra: Partial<Run> = {},
): Run => ({
	id,
	agent_id,
	status: 'done',
	resumes: 0,
	needs: null,
	result,
	error: null,
	...extra,
});

/** A room in one fixed state, as the eval sees it. */
function runtime(
	room: { messages: FactoryMessage[]; turns: FactoryTurn[] },
	runs: Run[],
	extra: Partial<FactoryEvalRuntime> = {},
): FactoryEvalRuntime {
	return {
		thread: async () => room,
		run: async (id) => runs.find((item) => item.id === id),
		decisions: async () => [],
		answer: async () => true,
		cancel: async () => true,
		...extra,
	};
}

const input = (root_run_ids: string[]) => ({
	factory_id: 'factory',
	thread_id: 'thread',
	root_run_ids,
	members,
	prior_message_ids: [],
	timeout_ms: 200,
	poll_ms: 1,
});

const asking: FactoryEvalPhase = {
	name: 'ask',
	prompt: 'Ask',
	recipients: ['lead'],
	asks: ['first', 'second'],
	expected: 'RESULT=a|b',
	replies: { first: 'WORD=a', second: 'WORD=b' },
	answers: [],
};

// The lead is addressed, asks both specialists, and reports their replies.
const asked_room = () => ({
	messages: [
		message('m1', null, ['lead'], 'Ask', null),
		message('m2', 'lead', [], 'Asking.', 'l1'),
		message('m3', 'lead', ['ada', 'bo'], 'Codewords?', 'l1'),
		message('m4', 'ada', ['lead'], 'WORD=a', 'a1'),
		message('m5', 'bo', ['lead'], 'WORD=b', 'b1'),
		message('m6', 'lead', [], 'RESULT=a|b', 'l2'),
	],
	turns: [
		turn('l1', 'lead', 'm1'),
		turn('a1', 'ada', 'm3', 'l1'),
		turn('b1', 'bo', 'm3', 'l1'),
		turn('l2', 'lead', 'm3'),
	],
});

const asked_runs = () => [
	run('l1', 'lead', 'Asking.'),
	run('a1', 'ada', 'WORD=a'),
	run('b1', 'bo', 'WORD=b'),
	run('l2', 'lead', 'RESULT=a|b'),
];

test('cases use a fresh nonce for every value a model could guess', () => {
	const text = JSON.stringify(factory_eval_cases('nonce-1'));

	for (const word of ['cedar', 'heron', 'orchid', 'maple', 'birch'])
		expect(text).toContain(`${word}-nonce-1`);
});

test('passes when the lead asks the room and reports the replies', async () => {
	const evidence = await evaluate_factory_phase(
		runtime(asked_room(), asked_runs()),
		asking,
		input(['l1']),
	);

	expect(evidence.error).toBeUndefined();
	expect(evidence.pass).toBe(true);
	expect(evidence.checks).toEqual({
		asked: true,
		lead_followup: true,
		questions_answered: true,
		listeners_quiet: true,
		all_runs_done: true,
		specialist_replies: true,
		final_replies: true,
	});
});

test('a lead that answers without asking does not pass', async () => {
	const evidence = await evaluate_factory_phase(
		runtime(
			{
				messages: [
					message('m1', null, ['lead'], 'Ask', null),
					message('m2', 'lead', [], 'RESULT=a|b', 'l1'),
				],
				turns: [turn('l1', 'lead', 'm1')],
			},
			[run('l1', 'lead', 'RESULT=a|b')],
		),
		asking,
		input(['l1']),
	);

	expect(evidence.pass).toBe(false);
	expect(evidence.error).toContain('without asking');
});

test('asking only some of the members fails the asked check', async () => {
	const room = asked_room();

	room.messages[2] = message(
		'm3',
		'lead',
		['ada'],
		'Codewords?',
		'l1',
	);
	room.turns = room.turns.filter((item) => item.run_id !== 'b1');
	room.messages = room.messages.filter((item) => item.id !== 'm5');

	const evidence = await evaluate_factory_phase(
		runtime(
			room,
			asked_runs().filter((item) => item.id !== 'b1'),
		),
		asking,
		input(['l1']),
	);

	expect(evidence.pass).toBe(false);
	expect(evidence.error).toContain('asked');
});

test('a wrong specialist reply fails even when the lead reports the right line', async () => {
	const runs = asked_runs();

	runs[1] = run('a1', 'ada', 'WORD=wrong');

	const evidence = await evaluate_factory_phase(
		runtime(asked_room(), runs),
		asking,
		input(['l1']),
	);

	expect(evidence.pass).toBe(false);
	expect(evidence.error).toContain('specialist_replies');
});

test('members addressed together each reply for themselves', async () => {
	const evidence = await evaluate_factory_phase(
		runtime(
			{
				messages: [
					message('m1', null, ['ada', 'bo'], 'Words?', null),
					message('m2', 'ada', [], 'WORD=a', 'a1'),
					message('m3', 'bo', [], 'WORD=b', 'b1'),
				],
				turns: [turn('a1', 'ada', 'm1'), turn('b1', 'bo', 'm1')],
			},
			[run('a1', 'ada', 'WORD=a'), run('b1', 'bo', 'WORD=b')],
		),
		{
			...asking,
			recipients: ['first', 'second'],
			asks: [],
			expected: '',
		},
		input(['a1', 'b1']),
	);

	expect(evidence.error).toBeUndefined();
	expect(evidence.pass).toBe(true);
});

test.each([
	['stays quiet', [], true],
	['speaks up', [message('m3', 'ada', [], 'Me too', 'a1')], false],
])('a member reading along that %s', async (_label, extra, pass) => {
	const evidence = await evaluate_factory_phase(
		runtime(
			{
				messages: [
					message('m1', null, ['lead'], 'Ready?', null),
					message('m2', 'lead', [], 'READY', 'l1'),
					...extra,
				],
				turns: [
					turn('l1', 'lead', 'm1'),
					turn('a1', 'ada', 'm1', null, 'done', true),
				],
			},
			[run('l1', 'lead', 'READY'), run('a1', 'ada', '(quiet)')],
		),
		{
			...asking,
			asks: [],
			expected: 'READY',
			quiet: ['first'],
		},
		input(['l1']),
	);

	expect(evidence.pass).toBe(pass);
	expect(evidence.checks.listeners_quiet).toBe(pass);
});

test('a member that was never given the message does not count as quiet', async () => {
	const evidence = await evaluate_factory_phase(
		runtime(
			{
				messages: [
					message('m1', null, ['lead'], 'Ready?', null),
					message('m2', 'lead', [], 'READY', 'l1'),
				],
				turns: [turn('l1', 'lead', 'm1')],
			},
			[run('l1', 'lead', 'READY')],
		),
		{ ...asking, asks: [], expected: 'READY', quiet: ['first'] },
		input(['l1']),
	);

	expect(evidence.checks.listeners_quiet).toBe(false);
});

test('answers a specialist question through the decision inbox, once', async () => {
	const room = {
		messages: [
			message('m1', null, ['lead'], 'Ask', null),
			message('m3', 'lead', ['ada'], 'Get the code', 'l1'),
		],
		turns: [
			turn('l1', 'lead', 'm1'),
			turn('a1', 'ada', 'm3', 'l1', 'needs_input'),
		],
	};

	const answer = vi.fn(async () => true);

	const evidence = await evaluate_factory_phase(
		runtime(
			room,
			[
				run('l1', 'lead', 'Asking.'),
				run('a1', 'ada', null, {
					status: 'needs_input',
					needs: 'What is the project code?',
					resumes: 2,
				}),
			],
			{
				answer,
				decisions: async () => [
					{
						id: 'a1',
						factory_id: 'factory',
						thread_id: 'thread',
						resumes: 2,
					},
				],
			},
		),
		{
			...asking,
			asks: ['first'],
			answers: [{ question: 'project code', answer: 'cedar' }],
		},
		input(['l1']),
	);

	// The room never moves on in this fixture, so the phase times out,
	// having answered the one pause it saw exactly once.
	expect(answer).toHaveBeenCalledExactlyOnceWith('a1', 'cedar', 2);
	expect(evidence.answers).toHaveLength(1);
	expect(evidence.error).toContain('Timed out');
});

test.each([
	['an unexpected question', 'What colour?', 'Unexpected question'],
	[
		'combined questions',
		'What are the project code and delivery code?',
		'combined',
	],
])('%s fails the phase', async (_label, needs, error) => {
	const evidence = await evaluate_factory_phase(
		runtime(
			{
				messages: [
					message('m1', null, ['lead'], 'Ask', null),
					message('m3', 'lead', ['ada'], 'Get the codes', 'l1'),
				],
				turns: [
					turn('l1', 'lead', 'm1'),
					turn('a1', 'ada', 'm3', 'l1', 'needs_input'),
				],
			},
			[
				run('l1', 'lead', 'Asking.'),
				run('a1', 'ada', null, { status: 'needs_input', needs }),
			],
		),
		{
			...asking,
			asks: ['first'],
			answers: [
				{ question: 'project code', answer: 'cedar' },
				{ question: 'delivery code', answer: 'heron' },
			],
		},
		input(['l1']),
	);

	expect(evidence.pass).toBe(false);
	expect(evidence.error).toContain(error);
});

test('a question from the lead fails the phase', async () => {
	const evidence = await evaluate_factory_phase(
		runtime(
			{
				messages: [message('m1', null, ['lead'], 'Ask', null)],
				turns: [turn('l1', 'lead', 'm1', null, 'needs_input')],
			},
			[
				run('l1', 'lead', null, {
					status: 'needs_input',
					needs: 'What is the project code?',
				}),
			],
		),
		asking,
		input(['l1']),
	);

	expect(evidence.error).toContain('not the lead');
});

test('a failed turn fails the phase with its error', async () => {
	const evidence = await evaluate_factory_phase(
		runtime(
			{
				messages: [message('m1', null, ['lead'], 'Ask', null)],
				turns: [turn('l1', 'lead', 'm1', null, 'failed')],
			},
			[run('l1', 'lead', null, { status: 'failed', error: 'boom' })],
		),
		asking,
		input(['l1']),
	);

	expect(evidence.error).toContain('boom');
});

test('cleanup stops follow-ups that stopping a member queues', async () => {
	const rounds = [
		[turn('a1', 'ada', 'm3', 'l1', 'running')],
		[turn('l2', 'lead', 'm3', null, 'queued')],
		[],
	];

	const cancel = vi.fn(async () => true);

	await stop_factory_eval(
		runtime({ messages: [], turns: [] }, [], {
			thread: async () => ({
				messages: [],
				turns: rounds.shift() ?? [],
			}),
			cancel,
		}),
	);
	expect(cancel.mock.calls).toEqual([['a1'], ['l2']]);
});

test('a room or a run that disappears fails the phase', async () => {
	const no_room = await evaluate_factory_phase(
		runtime(asked_room(), asked_runs(), {
			thread: async () => undefined,
		}),
		asking,
		input(['l1']),
	);

	expect(no_room).toMatchObject({
		pass: false,
		error: 'Factory room disappeared.',
		messages: [],
		checks: {},
	});

	const no_run = await evaluate_factory_phase(
		runtime(
			asked_room(),
			asked_runs().filter((item) => item.id !== 'b1'),
		),
		asking,
		input(['l1']),
	);

	expect(no_run.error).toBe('Run b1 disappeared.');
	expect(no_run.pass).toBe(false);
});

test('a cancelled turn fails the phase, saying no error was reported', async () => {
	const runs = asked_runs();

	runs[2] = run('b1', 'bo', null, { status: 'cancelled' });

	const evidence = await evaluate_factory_phase(
		runtime(asked_room(), runs),
		asking,
		input(['l1']),
	);

	expect(evidence.error).toBe('Run b1 cancelled: no error reported');
	expect(evidence.runs).toHaveLength(4);
});

test('messages from before the phase, and turns it did not set off, are left out', async () => {
	const room = asked_room();

	room.messages.unshift(
		message('m0', 'lead', ['ada'], 'Earlier', 'l0'),
	);
	room.turns.unshift(
		turn('l0', 'lead', 'm-older'),
		turn('a0', 'ada', 'm0', 'l0', 'failed'),
	);

	const evidence = await evaluate_factory_phase(
		runtime(room, asked_runs()),
		asking,
		{ ...input(['l1']), prior_message_ids: ['m0'] },
	);

	expect(evidence.error).toBeUndefined();
	expect(evidence.pass).toBe(true);
	expect(evidence.messages.map((item) => item.id)).toEqual([
		'm1',
		'm2',
		'm3',
		'm4',
		'm5',
		'm6',
	]);
	expect(evidence.turns.map((item) => item.run_id)).toEqual([
		'l1',
		'a1',
		'b1',
		'l2',
	]);
	expect(evidence.runs.map((item) => item.id)).toEqual([
		'l1',
		'a1',
		'b1',
		'l2',
	]);
});

test('a lead that asks twice, or a member that asks when it should reply, fails the phase', async () => {
	const room = asked_room();

	room.messages.push(message('m7', 'lead', ['ada'], 'Again?', 'l2'));
	room.turns.push(turn('a2', 'ada', 'm7', 'l2'));

	const twice = await evaluate_factory_phase(
		runtime(room, [...asked_runs(), run('a2', 'ada', 'WORD=a')]),
		asking,
		input(['l1']),
	);

	expect(twice.error).toBe('The lead asked more than once.');

	const member = await evaluate_factory_phase(
		runtime(asked_room(), asked_runs()),
		{ ...asking, asks: [] },
		input(['l1']),
	);

	expect(member.error).toBe(
		'A member asked others when it should reply itself.',
	);
});

const paused_room = () => ({
	messages: [
		message('m1', null, ['lead'], 'Ask', null),
		message('m3', 'lead', ['ada'], 'Get the code', 'l1'),
	],
	turns: [
		turn('l1', 'lead', 'm1'),
		turn('a1', 'ada', 'm3', 'l1', 'needs_input'),
	],
});

const paused_runs = (extra: Partial<Run> = {}) => [
	run('l1', 'lead', 'Asking.'),
	run('a1', 'ada', null, {
		status: 'needs_input',
		needs: 'What is the Project Code?',
		resumes: 2,
		...extra,
	}),
];

const one_question: FactoryEvalPhase = {
	...asking,
	asks: ['first'],
	replies: { first: 'WORD=a' },
	answers: [{ question: 'project code', answer: 'cedar' }],
};

const decision = (change = {}) => ({
	id: 'a1',
	factory_id: 'factory',
	thread_id: 'thread',
	resumes: 2,
	...change,
});

test.each([
	['is not in the inbox', []],
	['is another run’s', [decision({ id: 'b1' })]],
	['is in another factory', [decision({ factory_id: 'other' })]],
	['is in another room', [decision({ thread_id: 'other' })]],
	['is of another pause', [decision({ resumes: 1 })]],
])(
	'a pause whose decision %s is not answered',
	async (_label, found) => {
		const answer = vi.fn(async () => true);

		const evidence = await evaluate_factory_phase(
			runtime(paused_room(), paused_runs(), {
				answer,
				decisions: async () => found,
			}),
			one_question,
			input(['l1']),
		);

		expect(evidence.error).toBe(
			'Paused run is missing or incorrect in the decision inbox.',
		);
		expect(answer).not.toHaveBeenCalled();
		expect(evidence.answers).toEqual([]);
	},
);

test('a rejected answer, a pause without a generation and a question nobody was asked for fail the phase', async () => {
	const rejected = await evaluate_factory_phase(
		runtime(paused_room(), paused_runs(), {
			answer: async () => false,
			decisions: async () => [decision()],
		}),
		one_question,
		input(['l1']),
	);

	expect(rejected.error).toBe(
		'Answer was rejected for the observed pause generation.',
	);
	expect(rejected.answers).toEqual([]);

	const no_generation = await evaluate_factory_phase(
		runtime(paused_room(), paused_runs({ resumes: undefined })),
		one_question,
		input(['l1']),
	);

	expect(no_generation.error).toBe(
		'Question has no pause generation.',
	);

	const none_expected = await evaluate_factory_phase(
		runtime(paused_room(), paused_runs({ needs: null })),
		{ ...one_question, answers: [] },
		input(['l1']),
	);

	expect(none_expected.error).toBe('Unexpected question: (empty)');

	// A member the lead did not ask may not pause the room.
	const room = paused_room();

	room.turns.unshift(turn('b1', 'bo', 'm1', null, 'needs_input'));

	const unasked = await evaluate_factory_phase(
		runtime(room, [
			...paused_runs(),
			run('b1', 'bo', null, { status: 'needs_input', needs: 'Why?' }),
		]),
		one_question,
		input(['l1', 'b1']),
	);

	expect(unasked.error).toBe(
		'The specialist must ask the questions, not the lead.',
	);
});

test('answers the pause it sees, then passes when the room finishes', async () => {
	const answered: [string, string, number][] = [];
	const done = () => answered.length > 0;

	const finished = {
		messages: [
			...paused_room().messages,
			message('m4', 'ada', ['lead'], ' WORD=a\n', 'a1'),
			message('m6', 'lead', [], 'RESULT=a|b', 'l2'),
		],
		turns: [
			turn('l1', 'lead', 'm1'),
			turn('a1', 'ada', 'm3', 'l1'),
			turn('l2', 'lead', 'm3'),
		],
	};

	const evidence = await evaluate_factory_phase(
		{
			thread: async () => (done() ? finished : paused_room()),
			run: async (id) =>
				(done()
					? [
							run('l1', 'lead', 'Asking.'),
							run('a1', 'ada', 'WORD=a ', { resumes: 3 }),
							run('l2', 'lead', 'RESULT=a|b'),
						]
					: paused_runs()
				).find((item) => item.id === id),
			decisions: async () => [decision()],
			answer: async (id, answer, resumes) => {
				answered.push([id, answer, resumes]);

				return true;
			},
			cancel: async () => true,
		},
		one_question,
		input(['l1']),
	);

	expect(answered).toEqual([['a1', 'cedar', 2]]);
	expect(evidence).toMatchObject({
		name: 'ask',
		pass: true,
		expected: 'RESULT=a|b',
		answers: [
			{
				run_id: 'a1',
				resumes: 2,
				question: 'What is the Project Code?',
				answer: 'cedar',
			},
		],
		checks: {
			asked: true,
			lead_followup: true,
			questions_answered: true,
			listeners_quiet: true,
			all_runs_done: true,
			specialist_replies: true,
			final_replies: true,
		},
	});
	expect(evidence.error).toBeUndefined();
	expect(evidence.seconds).toBe(0);
	expect(Object.keys(evidence.checks)).toEqual([
		'asked',
		'lead_followup',
		'questions_answered',
		'listeners_quiet',
		'all_runs_done',
		'specialist_replies',
		'final_replies',
	]);
});

test('a finished room names every check that failed, in order', async () => {
	const room = asked_room();

	// The lead's last line goes to a member, and ada's reply is not in the room.
	room.messages[5] = message(
		'm6',
		'lead',
		['ada'],
		'RESULT=a|b',
		'l2',
	);
	room.messages = room.messages.filter((item) => item.id !== 'm4');

	const evidence = await evaluate_factory_phase(
		runtime(room, asked_runs()),
		{
			...asking,
			answers: [{ question: 'project code', answer: 'cedar' }],
		},
		// The follow-up must be a new turn, not one the user's message queued.
		input(['l1', 'l2']),
	);

	expect(evidence.pass).toBe(false);
	expect(evidence.error).toBe(
		'Failed checks: lead_followup, questions_answered, specialist_replies, final_replies',
	);
	expect(evidence.checks).toEqual({
		asked: true,
		lead_followup: false,
		questions_answered: false,
		listeners_quiet: true,
		all_runs_done: true,
		specialist_replies: false,
		final_replies: false,
	});
});

test('the lead’s final line must be its result and its message to the room', async () => {
	const runs = asked_runs();

	runs[3] = run('l2', 'lead', 'RESULT=a|c');

	const evidence = await evaluate_factory_phase(
		runtime(asked_room(), runs),
		asking,
		input(['l1']),
	);

	expect(evidence.error).toBe('Failed checks: final_replies');
});

test('a member that replies with another member’s line does not pass', async () => {
	const evidence = await evaluate_factory_phase(
		runtime(
			{
				messages: [
					message('m1', null, ['ada', 'bo'], 'Words?', null),
					message('m2', 'ada', [], 'WORD=b', 'a1'),
					message('m3', 'bo', [], 'WORD=b', 'b1'),
				],
				turns: [turn('a1', 'ada', 'm1'), turn('b1', 'bo', 'm1')],
			},
			[run('a1', 'ada', 'WORD=b'), run('b1', 'bo', 'WORD=b')],
		),
		{ ...asking, recipients: ['first', 'second'], asks: [] },
		input(['a1', 'b1']),
	);

	expect(evidence.error).toBe('Failed checks: final_replies');
});

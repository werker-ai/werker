import type { EntryRecord } from '@earendil-works/pi-durable';
import { expect, test } from 'vitest';
import { read_spans, spans_of } from './spans.ts';

type Message = NonNullable<EntryRecord['model']>[number];

// SAFETY: durable IDs are numbers branded by kind; the fixture makes
// its own.
const conversation = 7 as EntryRecord['conversationId'];

const entry = (id: number, ...model: Message[]): EntryRecord => ({
	// SAFETY: as above, a fixture entry ID.
	id: id as EntryRecord['id'],
	conversationId: conversation,
	kind: 'pi.message',
	model,
});

const usage = (input: number, output: number, cost: number) => ({
	input,
	output,
	cacheRead: 10,
	cacheWrite: 0,
	totalTokens: input + output + 10,
	cost: {
		input: 0,
		output: 0,
		cacheRead: 0,
		cacheWrite: 0,
		total: cost,
	},
});

const t0 = Date.parse('2026-11-23T10:00:00.000Z');

const assistant = (
	at: number,
	content: Extract<Message, { role: 'assistant' }>['content'],
	extra: Partial<Extract<Message, { role: 'assistant' }>> = {},
): Message => ({
	role: 'assistant',
	content,
	api: 'openai-responses',
	provider: 'openai',
	model: 'gpt-test',
	usage: usage(1000, 50, 0.002),
	stopReason: 'toolUse',
	timestamp: t0 + at,
	...extra,
});

// A step: the prompt, a turn calling Code Mode (which ran the shell
// twice, once failing) and a shell call with a failed result, then a
// final turn that answers. The second result has no durationMs.
const entries: EntryRecord[] = [
	entry(1, {
		role: 'user',
		content:
			'Count the files. Use key sk-abcdefghijklmnopqrstuvwxyz12',
		timestamp: t0,
	}),
	entry(
		2,
		assistant(
			100,
			[
				{ type: 'thinking', thinking: 'secret reasoning' },
				{ type: 'text', text: 'Looking.' },
				{
					type: 'toolCall',
					id: 'call-a',
					name: 'code_mode',
					arguments: { code: 'await shell({command: "ls"})' },
				},
				{
					type: 'toolCall',
					id: 'call-b',
					name: 'github_git',
					arguments: {
						url: 'https://github.com/x/y',
						token: 'ghp_abcdefghijklmnopqrstuvwxyz0123',
					},
				},
			],
			{ durationMs: 900 },
		),
	),
	entry(3, {
		role: 'toolResult',
		toolCallId: 'call-a',
		toolName: 'code_mode',
		content: [{ type: 'text', text: '3 files' }],
		isError: false,
		timestamp: t0 + 3000,
		durationMs: 2000,
		nestedCalls: {
			complete: true,
			calls: [
				{
					id: 'n1',
					name: 'shell',
					arguments: { command: 'ls' },
					status: 'ok',
					durationMs: 1200,
				},
				{
					id: 'n2',
					name: 'shell',
					arguments: { command: 'false' },
					status: 'error',
					durationMs: 300,
					error: 'exit 1',
				},
			],
		},
	}),
	entry(4, {
		role: 'toolResult',
		toolCallId: 'call-b',
		toolName: 'github_git',
		content: [{ type: 'text', text: 'fatal: not found' }],
		details: { exit_code: 128 },
		isError: true,
		timestamp: t0 + 1500,
	}),
	entry(
		5,
		assistant(3500, [{ type: 'text', text: 'There are 3 files.' }], {
			stopReason: 'stop',
			durationMs: 400,
			usage: usage(1200, 20, 0.001),
		}),
	),
];

const place = {
	kind: 'step' as const,
	step_resume: 0,
	step_position: 1,
};

test('one span per turn and per tool call, with nested calls under theirs', () => {
	const spans = spans_of(conversation, entries, place);

	expect(
		spans.map((span) => [span.span_key, span.kind, span.turn_index]),
	).toEqual([
		['turn:2:0', 'turn', 0],
		['tool:call-a', 'tool', 0],
		['nested:call-a:n1', 'tool', 0],
		['nested:call-a:n2', 'tool', 0],
		['tool:call-b', 'tool', 0],
		['turn:5:0', 'turn', 1],
	]);

	expect(
		spans.every(
			(span) =>
				span.conversation_id === '7' &&
				span.step_position === 1 &&
				span.conversation_kind === 'step',
		),
	).toBe(true);
});

test('a turn keeps its model, tokens, cost, time and visible text', () => {
	const [turn] = spans_of(conversation, entries, place);

	expect(turn).toMatchObject({
		model: 'openai/gpt-test',
		input_tokens: 1000,
		output_tokens: 50,
		cache_read_tokens: 10,
		cost_usd: 0.002,
		duration_ms: 900,
		stop_reason: 'toolUse',
		started_at: '2026-11-23T10:00:00.100Z',
		output_summary: 'Looking.',
		is_error: false,
	});
	// The prompt, with the key in it redacted.
	expect(turn?.input_summary).toContain('Count the files.');
	expect(turn?.input_summary).not.toContain('abcdefghijklmnop');
});

test('a tool call takes its own duration, else the time after its turn', () => {
	const spans = spans_of(conversation, entries, place);
	const code = spans.find((span) => span.span_key === 'tool:call-a');
	const git = spans.find((span) => span.span_key === 'tool:call-b');

	expect(code).toMatchObject({
		duration_ms: 2000,
		started_at: '2026-11-23T10:00:01.000Z',
		input_summary: 'await shell({command: "ls"})',
		output_summary: '3 files',
		is_error: false,
	});
	// No durationMs: from the turn's end (100 + 900) to the result (1500).
	expect(git).toMatchObject({
		duration_ms: 500,
		started_at: '2026-11-23T10:00:01.000Z',
		is_error: true,
		error_text: 'fatal: not found',
		exit_code: 128,
	});
	expect(git?.input_summary).toContain('https://github.com/x/y');
	expect(git?.input_summary).not.toContain('ghp_');
});

test('nested calls are laid out one after another inside their parent', () => {
	const spans = spans_of(conversation, entries, place);

	const [first, second] = spans.filter(
		(span) => span.parent_tool_call_id === 'call-a',
	);

	expect(first).toMatchObject({
		tool_name: 'shell',
		started_at: '2026-11-23T10:00:01.000Z',
		duration_ms: 1200,
		input_summary: 'ls',
		is_error: false,
	});
	expect(second).toMatchObject({
		started_at: '2026-11-23T10:00:02.200Z',
		duration_ms: 300,
		is_error: true,
		error_text: 'exit 1',
	});
});

test('a call without a result is unfinished and has no duration', () => {
	const spans = spans_of(conversation, entries.slice(0, 2), place);
	const open = spans.find((span) => span.span_key === 'tool:call-a');

	expect(open).toMatchObject({
		duration_ms: null,
		output_summary: null,
		is_error: false,
	});
});

test('entries inherited from another conversation are left out', () => {
	const other = entries.map((item) => ({
		...item,
		// SAFETY: a fixture conversation ID.
		conversationId: 8 as EntryRecord['conversationId'],
	}));

	expect(spans_of(conversation, other, place)).toEqual([]);
});

test('the whole run is read from storage, a page at a time', async () => {
	const storage: Parameters<typeof read_spans>[0] = {
		scanConversations: async () => ({
			items: [{ id: conversation }],
		}),
		scanEntries: async (_query, _limit, cursor) =>
			cursor
				? { items: entries.slice(3) }
				: { items: entries.slice(0, 3), next: { page: 2 } },
	};

	const spans = await read_spans(storage, () => place);

	expect(spans).toHaveLength(6);
});

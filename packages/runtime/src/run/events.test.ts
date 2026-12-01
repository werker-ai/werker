import type { EntryRecord } from '@earendil-works/pi-durable';
import { insert_run_event, type Db } from '@werkerai/db';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { activity_of, answer_of, recorder } from './events.ts';

vi.mock('@werkerai/db', () => ({ insert_run_event: vi.fn() }));

type Message = NonNullable<EntryRecord['model']>[number];

const entry = (...model: Message[]): EntryRecord => ({
	// SAFETY: durable IDs are numbers branded by kind; the fixture
	// makes its own.
	id: 1 as EntryRecord['id'],
	// SAFETY: as above, a fixture conversation ID.
	conversationId: 7 as EntryRecord['conversationId'],
	kind: 'pi.message',
	model,
});

const assistant = (
	content: Extract<Message, { role: 'assistant' }>['content'],
): Message => ({
	role: 'assistant',
	content,
	api: 'openai-responses',
	provider: 'openai',
	model: 'gpt-test',
	usage: {
		input: 0,
		output: 0,
		cacheRead: 0,
		cacheWrite: 0,
		totalTokens: 0,
		cost: {
			input: 0,
			output: 0,
			cacheRead: 0,
			cacheWrite: 0,
			total: 0,
		},
	},
	stopReason: 'stop',
	timestamp: 0,
});

const mixed = entry(
	assistant([
		{ type: 'text', text: '# Report\n\nTwo  pages changed.' },
		{
			type: 'toolCall',
			id: 'call',
			name: 'codemode',
			arguments: { code: 'return 1' },
		},
	]),
	assistant([{ type: 'text', text: 'Done.\n' }]),
);

test('an answer keeps its line breaks and leaves tool calls out', () => {
	expect(answer_of(mixed)).toBe(
		'# Report\n\nTwo  pages changed.\n\nDone.',
	);
});

test('activity keeps each text’s line breaks and gives each tool call its own one-line event', () => {
	expect(activity_of(mixed)).toEqual([
		'# Report\n\nTwo  pages changed.',
		'tool codemode({"code":"return 1"})',
		'Done.',
	]);
});

test('a message whose content is a string is its text', () => {
	const plain = entry({
		role: 'user',
		content: ' Count the\nfiles. ',
		timestamp: 0,
	});

	expect(answer_of(plain)).toBe('Count the\nfiles.');
	expect(activity_of(plain)).toEqual(['Count the\nfiles.']);
});

test('an entry with no messages has no text', () => {
	const empty: EntryRecord = {
		id: mixed.id,
		conversationId: mixed.conversationId,
		kind: 'pi.note',
	};

	expect(answer_of(empty)).toBe('');
	expect(activity_of(empty)).toEqual([]);
});

// SAFETY: the recorder only hands the database on to insert_run_event,
// which is faked here.
const db = {} as Db;

// SAFETY: the recorder ignores what a write returns.
const inserted = {} as Awaited<ReturnType<typeof insert_run_event>>;

let logged: string[] = [];

beforeEach(() => {
	logged = [];
	vi.mocked(insert_run_event).mockReset();
	vi.spyOn(console, 'log').mockImplementation((line: string) => {
		logged.push(line.replace(/^\[[^\]]+\] /, ''));
	});
});

afterEach(() => {
	vi.restoreAllMocks();
});

test('events are written one at a time, in the order recorded', async () => {
	const order: string[] = [];
	const first = Promise.withResolvers<undefined>();

	vi.mocked(insert_run_event).mockImplementation(
		async (_db, _workspace, _run, _kind, text) => {
			order.push(`start ${text}`);

			// The first write is slow; the second must still wait for it.
			if (text === 'one') await first.promise;
			order.push(`end ${text}`);

			return inserted;
		},
	);

	const events = recorder(db, 'workspace', 'run-0001-abcd');

	events.record('status', 'one');
	events.record('pi.message', 'two', null);
	await Promise.resolve();
	expect(order).toEqual(['start one']);
	first.resolve(undefined);
	await events.flushed();
	expect(order).toEqual([
		'start one',
		'end one',
		'start two',
		'end two',
	]);
	expect(insert_run_event).toHaveBeenNthCalledWith(
		2,
		db,
		'workspace',
		'run-0001-abcd',
		'pi.message',
		'two',
		null,
	);
});

test('a failed write is logged and does not stop later events', async () => {
	vi.mocked(insert_run_event)
		.mockRejectedValueOnce(new Error('Database unavailable'))
		.mockResolvedValue(inserted);

	const events = recorder(db, 'workspace', 'run-0001-abcd');

	events.record('status', 'one');
	events.record('status', 'two');
	await events.flushed();
	expect(insert_run_event).toHaveBeenCalledTimes(2);
	expect(logged).toEqual([
		'run run-0001 one',
		'run run-0001 two',
		'run run-0001 event write failed: Error: Database unavailable',
	]);
});

test('a status is logged as it is, anything else with its kind and at most 300 characters', () => {
	const events = recorder(db, 'workspace', 'run-0001-abcd');

	events.record('status', 'claimed (attempt 1)');
	events.record('pi.message', 'x'.repeat(400));
	expect(logged).toEqual([
		'run run-0001 claimed (attempt 1)',
		`run run-0001 pi.message: ${'x'.repeat(300)}`,
	]);
});

test('a creation line is stored as it is written and logged once, when done', async () => {
	const events = recorder(db, 'workspace', 'run-0001-abcd');

	const line = {
		type: 'creation' as const,
		line: 'a',
		kind: 'saying' as const,
		text: 'Planning',
		done: false,
	};

	events.record('creation', 'Planning', line);
	events.record('creation', 'Planning one agent.', {
		...line,
		done: true,
	});
	expect(logged).toEqual([
		'run run-0001 creation: Planning one agent.',
	]);
	await events.flushed();
	expect(insert_run_event).toHaveBeenCalledTimes(2);
});

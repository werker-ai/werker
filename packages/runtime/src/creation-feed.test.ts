import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import {
	creation_feed,
	creation_lines,
	type CreationLine,
} from './creation-feed.ts';

const names = new Map([['c1', 'Svelte']]);

const assistant = (content: object[], timestamp = 1) => ({
	model: [{ role: 'assistant', content, timestamp }],
});

const looked = (id: string) => ({
	model: [
		{
			role: 'toolResult',
			toolCallId: id,
			toolName: 'codemode',
			isError: false,
			details: {
				calls: [
					{
						id: 1,
						name: 'connections_list',
						args: '{}',
						status: 'ok',
					},
					{
						id: 2,
						name: 'mcp_list_tools',
						args: '{"connection_id":"c1"}',
						status: 'ok',
					},
				],
			},
		},
	],
});

test('a finished answer gives a line for what was thought, said and looked at', () => {
	const lines = creation_lines(
		{
			entries: [
				assistant([
					{ type: 'thinking', thinking: 'They want docs.' },
					{ type: 'text', text: 'Checking what Svelte offers.' },
					{ type: 'toolCall', id: 'call-1', name: 'codemode' },
				]),
				looked('call-1'),
			],
		},
		names,
		'0.',
	);

	expect(lines).toEqual([
		{
			line: '0.0.0',
			kind: 'thinking',
			text: 'They want docs.',
			done: true,
		},
		{
			line: '0.0.1',
			kind: 'saying',
			text: 'Checking what Svelte offers.',
			done: true,
		},
		{
			line: '0.0.2',
			kind: 'looking',
			text: '',
			done: true,
			looked: [{ connection: null }, { connection: 'Svelte' }],
		},
	]);
});

test('a partial answer starts the line its finished answer completes', () => {
	const partial = creation_lines(
		{
			entries: [],
			live: {
				generation: {
					message: {
						role: 'assistant',
						content: [{ type: 'text', text: 'Planning one' }],
						timestamp: 5,
					},
				},
			},
		},
		names,
		'0.',
	);

	const finished = creation_lines(
		{
			entries: [
				assistant([{ type: 'text', text: 'Planning one agent.' }], 5),
			],
			// The live document can still hold the answer for a moment.
			live: {
				generation: {
					message: {
						role: 'assistant',
						content: [{ type: 'text', text: 'Planning one' }],
						timestamp: 5,
					},
				},
			},
		},
		names,
		'0.',
	);

	expect(partial).toEqual([
		{
			line: '0.0.0',
			kind: 'saying',
			text: 'Planning one',
			done: false,
		},
	]);
	expect(finished).toEqual([
		{
			line: '0.0.0',
			kind: 'saying',
			text: 'Planning one agent.',
			done: true,
		},
	]);
});

test('a running look shows what it has read so far, and keeps it once the live calls are gone', () => {
	const memory = new Map();

	const entries = [
		assistant([{ type: 'toolCall', id: 'call-1', name: 'codemode' }]),
	];

	const running = creation_lines(
		{
			entries,
			live: {
				nestedTools: [
					{
						parentCallId: 'call-1',
						name: 'mcp_list_tools',
						arguments: { connection_id: 'c1' },
					},
				],
			},
		},
		names,
		'0.',
		memory,
	);

	const after = creation_lines(
		{ entries, live: {} },
		names,
		'0.',
		memory,
	);

	const expected = [
		{
			line: '0.0.0',
			kind: 'looking',
			text: '',
			done: false,
			looked: [{ connection: 'Svelte' }],
		},
	];

	expect(running).toEqual(expected);
	expect(after).toEqual(expected);
});

test('the tools that save or ask, and redacted thinking, give no line', () => {
	expect(
		creation_lines(
			{
				entries: [
					assistant([
						{ type: 'thinking', thinking: 'secret', redacted: true },
						{ type: 'toolCall', id: 'a', name: 'define_workflow' },
						{ type: 'toolCall', id: 'b', name: 'request_details' },
					]),
				],
			},
			names,
			'0.',
		),
	).toEqual([]);
});

beforeEach(() => {
	vi.useFakeTimers();
});

afterEach(() => {
	vi.useRealTimers();
});

const saying = (text: string) => ({
	entries: [],
	live: {
		generation: {
			message: {
				role: 'assistant',
				content: [{ type: 'text', text }],
			},
		},
	},
});

test('a line being written is published at most once per interval, and once more when done', () => {
	const published: CreationLine[] = [];

	const feed = creation_feed({
		prefix: '0.',
		names,
		publish: (line) => published.push(line),
		interval_ms: 500,
	});

	feed.update(saying('One'));
	feed.update(saying('One two'));
	feed.update(saying('One two three'));
	expect(published.map((line) => line.text)).toEqual(['One']);

	vi.advanceTimersByTime(500);
	expect(published.map((line) => line.text)).toEqual([
		'One',
		'One two three',
	]);

	feed.finish({
		entries: [assistant([{ type: 'text', text: 'One two three.' }])],
	});
	expect(published.at(-1)).toEqual({
		line: '0.0.0',
		kind: 'saying',
		text: 'One two three.',
		done: true,
	});
	expect(feed.last_said()).toBe('0.0.0');

	// Nothing changed: nothing more is published.
	feed.finish({
		entries: [assistant([{ type: 'text', text: 'One two three.' }])],
	});
	expect(published).toHaveLength(3);
});

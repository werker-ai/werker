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

test('a finished answer gives a line for thinking, what was said and what was looked at', () => {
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
		// That it thought, never what.
		{ line: '0.0.0', kind: 'thinking', text: '', done: true },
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

test('the tools that save or ask give no line', () => {
	expect(
		creation_lines(
			{
				entries: [
					assistant([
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

test('thinking gives a line without its text, redacted or not', () => {
	expect(
		creation_lines(
			{
				entries: [
					assistant([
						{ type: 'thinking', thinking: 'Hmm, actually…' },
						{ type: 'thinking', thinking: 'secret', redacted: true },
					]),
				],
			},
			names,
			'0.',
		),
	).toEqual([
		{ line: '0.0.0', kind: 'thinking', text: '', done: true },
		{ line: '0.0.1', kind: 'thinking', text: '', done: true },
	]);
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

test('text longer than a line carries keeps its end', () => {
	const [line] = creation_lines(
		{
			entries: [
				assistant([
					{ type: 'text', text: `  start${'x'.repeat(4000)}end  ` },
				]),
			],
		},
		names,
		'0.',
	);

	expect(line?.text).toHaveLength(4001);
	expect(line?.text.startsWith('…x')).toBe(true);
	expect(line?.text.endsWith('xend')).toBe(true);
});

test('messages the feed cannot read, plain text answers and empty text give no line', () => {
	expect(
		creation_lines(
			{
				entries: [
					{},
					{ model: [{ content: 'no role' }, { role: 7 }] },
					{ model: [{ role: 'assistant', content: 'Plain text.' }] },
					{ model: [{ role: 'assistant' }] },
					assistant([
						{ type: 'text', text: '   ' },
						{ type: 'text' },
						{ type: 'toolCall', name: 'codemode' },
						{ type: 'image' },
						{ type: 'text', text: 'Kept.' },
					]),
				],
				// A live document the feed cannot read is no live document.
				live: { nestedTools: 'none', generation: { message: {} } },
			},
			names,
			'p',
		),
	).toEqual([
		// The line keeps its place: the third answer's fifth part.
		{ line: 'p2.4', kind: 'saying', text: 'Kept.', done: true },
	]);
});

test('in a partial answer every part but the last is done', () => {
	const live = (timestamp?: number) => ({
		generation: {
			message: {
				role: 'assistant',
				content: [
					{ type: 'thinking', thinking: 'Hm.' },
					{ type: 'text', text: 'So' },
				],
				timestamp,
			},
		},
	});

	const lines = creation_lines(
		{
			entries: [assistant([{ type: 'text', text: 'First.' }], 1)],
			live: live(2),
		},
		names,
		'0.',
	);

	expect(lines).toEqual([
		{ line: '0.0.0', kind: 'saying', text: 'First.', done: true },
		{ line: '0.1.0', kind: 'thinking', text: '', done: true },
		{ line: '0.1.1', kind: 'saying', text: 'So', done: false },
	]);
	// Without a timestamp a partial answer cannot be matched to an entry.
	expect(
		creation_lines(
			{
				entries: [assistant([{ type: 'text', text: 'First.' }], 1)],
				live: live(),
			},
			names,
			'0.',
		),
	).toHaveLength(3);
});

test('a finished look names each thing once, and only what it can name', () => {
	const call = (name: string, args?: string) => ({ name, args });

	const lines = creation_lines(
		{
			entries: [
				assistant([
					{ type: 'toolCall', id: 'call-1', name: 'codemode' },
					{ type: 'toolCall', id: 'call-2', name: 'codemode' },
					{ type: 'toolCall', id: 'call-3', name: 'codemode' },
				]),
				{
					model: [
						{
							role: 'toolResult',
							toolCallId: 'call-1',
							toolName: 'codemode',
							details: {
								calls: [
									call('connections_list'),
									call('connections_list', '{}'),
									call('mcp_list_tools', '{"connection_id":"c1"}'),
									call('mcp_list_tools', '{"connection_id":"c1"}'),
									call('mcp_list_tools', '{"connection_id":"gone"}'),
									call('mcp_list_tools'),
									call('mcp_call_tool', '{"connection_id":"c1"}'),
								],
							},
						},
						// No details: a look that read nothing.
						{
							role: 'toolResult',
							toolCallId: 'call-2',
							toolName: 'codemode',
							details: null,
						},
						// Another tool's result, and one without a call, are not looks.
						{
							role: 'toolResult',
							toolCallId: 'call-3',
							toolName: 'define_workflow',
						},
						{ role: 'toolResult', toolName: 'codemode' },
					],
				},
			],
		},
		names,
		'0.',
	);

	expect(lines).toEqual([
		{
			line: '0.0.0',
			kind: 'looking',
			text: '',
			done: true,
			looked: [{ connection: null }, { connection: 'Svelte' }],
		},
		{
			line: '0.0.1',
			kind: 'looking',
			text: '',
			done: true,
			looked: [],
		},
		{
			line: '0.0.2',
			kind: 'looking',
			text: '',
			done: false,
			looked: [],
		},
	]);
});

test('a running look remembers each thing once across updates, and its result replaces what was remembered', () => {
	const memory = new Map();

	const entries = [
		assistant([{ type: 'toolCall', id: 'call-1', name: 'codemode' }]),
	];

	const nested = (name: string, connection_id?: string) => ({
		parentCallId: 'call-1',
		name,
		arguments: connection_id ? { connection_id } : undefined,
	});

	creation_lines(
		{
			entries,
			live: {
				nestedTools: [
					nested('mcp_list_tools', 'c1'),
					nested('mcp_list_tools', 'c1'),
					nested('mcp_list_tools', 'gone'),
					nested('shell'),
				],
			},
		},
		names,
		'0.',
		memory,
	);

	const [running] = creation_lines(
		{
			entries,
			live: {
				nestedTools: [
					nested('connections_list'),
					nested('mcp_list_tools', 'c1'),
				],
			},
		},
		names,
		'0.',
		memory,
	);

	expect(running?.looked).toEqual([
		{ connection: 'Svelte' },
		{ connection: null },
	]);
	expect(memory.get('call-1')).toEqual(running?.looked);

	const [done] = creation_lines(
		{
			entries: [
				...entries,
				{
					model: [
						{
							role: 'toolResult',
							toolCallId: 'call-1',
							toolName: 'codemode',
							details: { calls: [{ name: 'connections_list' }] },
						},
					],
				},
			],
		},
		names,
		'0.',
		memory,
	);

	expect(done).toMatchObject({
		done: true,
		looked: [{ connection: null }],
	});
});

import { expect, test } from 'vitest';
import { creation_lines } from './creation-feed.ts';

const call = {
	type: 'toolCall',
	id: 'call-1',
	name: 'look_up',
	arguments: {
		about: ' the current SvelteKit version ',
		connection_id: 'c1',
	},
};

const asked = {
	model: [{ role: 'assistant', content: [call], timestamp: 1 }],
};

const answered = {
	model: [
		{
			role: 'toolResult',
			toolCallId: 'call-1',
			toolName: 'look_up',
			isError: false,
		},
	],
};

test('a lookup gives a line saying what is looked up, live until its result is in', () => {
	const line = {
		line: '0.0.0',
		kind: 'lookup',
		text: 'the current SvelteKit version',
	};

	expect(
		creation_lines({ entries: [asked] }, new Map(), '0.'),
	).toEqual([{ ...line, done: false }]);
	expect(
		creation_lines({ entries: [asked, answered] }, new Map(), '0.'),
	).toEqual([{ ...line, done: true }]);
});

test('a lookup whose arguments are still being written has no text yet', () => {
	const lines = creation_lines(
		{
			entries: [],
			live: {
				generation: {
					message: {
						role: 'assistant',
						content: [{ type: 'toolCall', id: 'a', name: 'look_up' }],
					},
				},
			},
		},
		new Map(),
		'0.',
	);

	expect(lines).toEqual([
		{ line: '0.0.0', kind: 'lookup', text: '', done: false },
	]);
});

import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import {
	attached_files,
	given_text,
	ids,
	whole_number,
} from '../input.ts';
import { one_line, plain } from '../output.ts';
import { answer_operation } from './answer.ts';
import { recipients } from './factory.ts';
import { output_path } from './files.ts';

test('text comes from words or a file, not both', async () => {
	const file = join(
		mkdtempSync(join(tmpdir(), 'cli-')),
		'request.md',
	);

	writeFileSync(file, '  Do this\n');
	expect(await given_text(['Do', 'that'], undefined, 'text')).toBe(
		'Do that',
	);
	expect(await given_text([], file, 'text')).toBe('Do this');
	await expect(given_text(['Do'], file, 'text')).rejects.toThrow(
		'not both',
	);
	await expect(given_text([], undefined, 'text')).rejects.toThrow(
		'Give text',
	);
	await expect(
		given_text([], '/nowhere/at/all', 'text'),
	).rejects.toThrow('could not be read');
});

test('flags that are lists or numbers are read', () => {
	expect(ids(' a, b,,c')).toEqual(['a', 'b', 'c']);
	expect(ids(undefined)).toEqual([]);
	expect(whole_number('0', 'page')).toBe(0);

	for (const text of ['', '-1', '1.5', 'x'])
		expect(() => whole_number(text, 'page')).toThrow('--page');
});

test('attached files are read by path, named by their base name', () => {
	const folder = mkdtempSync(join(tmpdir(), 'cli-'));
	const file = join(folder, 'sales.csv');

	writeFileSync(file, '1,2');
	expect(attached_files(undefined)).toEqual([]);
	expect(attached_files(file)).toEqual([
		{
			name: 'sales.csv',
			media_type: '',
			content: Buffer.from('1,2').toString('base64'),
		},
	]);
	expect(() => attached_files(join(folder, 'none.png'))).toThrow(
		'could not be read',
	);
});

test('what an agent wrote cannot move the cursor', () => {
	expect(plain('a\u001b[2Jb\r\nc\td')).toBe('a[2Jb\nc\td');
	expect(one_line('a\n b '.repeat(50), 10)).toHaveLength(10);
});

const run = { questions: null, shaping: null };

const question = {
	label: 'Tone',
	question: 'Which?',
	example: null,
};

test.each([
	[run, { answers: ['Yes', 'please'] }, 'runs.answer'],
	[
		{ ...run, questions: [question] },
		{ answers: ['Plain'] },
		'runs.answer_creation',
	],
	[run, { answers: [], approve: true }, 'runs.approve_brief'],
	[run, { answers: [], start: true }, 'runs.start_creation'],
])('an answer goes to what the run asked', (asked, given, name) => {
	expect(answer_operation(asked, given).operation).toBe(name);
});

test.each([
	{ answers: [] },
	{ answers: ['Yes'], approve: true },
	{ answers: [], approve: true, start: true },
])('an answer is one thing', (given) => {
	expect(() => answer_operation(run, given)).toThrow('Give answers');
});

const members = [
	{ agent_id: 'a', role: 'member' },
	{ agent_id: 'b', role: 'lead' },
] as const;

test('a message goes to the lead unless someone is named', () => {
	expect(recipients(members, undefined)).toEqual(['b']);
	expect(recipients(members, 'a')).toEqual(['a']);
	expect(() => recipients([], undefined)).toThrow('--to');
});

test.each([
	['report.csv', 'report.csv'],
	['../../.bashrc', 'bashrc'],
	['a/b/c.txt', 'c.txt'],
	['..\\..\\x.txt', 'x.txt'],
])(
	'a file an agent called %s is written here as %s',
	(name, path) => {
		expect(output_path(name, undefined, true)).toBe(path);
	},
);

test('a file that is there is kept unless told otherwise', () => {
	const file = join(mkdtempSync(join(tmpdir(), 'cli-')), 'x');

	writeFileSync(file, 'kept');
	expect(() => output_path('x', file, false)).toThrow('--force');
	expect(output_path('x', file, true)).toBe(file);
	expect(() => output_path('..', undefined, true)).toThrow('--out');
});

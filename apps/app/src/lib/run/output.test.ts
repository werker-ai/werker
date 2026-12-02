import { describe, expect, it } from 'vitest';
import {
	codemode_parts,
	fold_request,
	instruction_parts,
	long_request,
	output_parts,
} from './output.js';

describe('output_parts', () => {
	it('pretty-prints JSON after a lead-in', () => {
		expect(
			output_parts('Script completed Output: {"a":1,"b":[2]}'),
		).toEqual({
			lead: 'Script completed Output:',
			code: '{\n  "a": 1,\n  "b": [\n    2\n  ]\n}',
			language: 'json',
		});
	});

	it('keeps text that is not JSON, or JSON cut short, as it is', () => {
		expect(output_parts('ok')).toEqual({
			lead: '',
			code: 'ok',
			language: 'text',
		});
		expect(output_parts('Output: {"a": 1, "b')).toEqual({
			lead: '',
			code: 'Output: {"a": 1, "b',
			language: 'text',
		});
	});
});

describe('codemode_parts', () => {
	it('reads the script from whole or cut-short arguments', () => {
		expect(codemode_parts('{"code":"const a = 1;"}', 'cut')).toEqual({
			lead: '',
			code: 'const a = 1;',
			language: 'javascript',
		});
		expect(
			codemode_parts('{"code":"const a = {\\n x: \\"y', 'cut'),
		).toEqual({
			lead: 'cut',
			code: 'const a = {\n x: "y…',
			language: 'javascript',
		});
		expect(codemode_parts('{"query":"x"}', 'cut')).toBeNull();
	});
});

describe('instruction_parts', () => {
	it('splits prose from lines of JSON', () => {
		expect(instruction_parts('Summarise the repo.')).toEqual([
			{ kind: 'text', text: 'Summarise the repo.' },
		]);
		expect(
			instruction_parts(
				'Messages so far:\n[{"from":"User"}]\n\nStay quiet [for now].',
			),
		).toEqual([
			{ kind: 'text', text: 'Messages so far:' },
			{ kind: 'json', code: '[\n  {\n    "from": "User"\n  }\n]' },
			{ kind: 'text', text: 'Stay quiet [for now].' },
		]);
		expect(instruction_parts('[not json]')).toEqual([
			{ kind: 'text', text: '[not json]' },
		]);
	});
});

describe('fold_request', () => {
	it('leaves a short request whole', () => {
		expect(long_request('Every day at 8:00')).toBe(false);
		expect(fold_request('Every day at 8:00')).toEqual({
			head: 'Every day at 8:00',
			rest: '',
		});
	});

	it('cuts a long request at a line break past halfway', () => {
		const first = 'a'.repeat(200);
		const text = `${first}\n${'b'.repeat(200)}`;

		expect(long_request(text)).toBe(true);
		expect(fold_request(text)).toEqual({
			head: first,
			rest: 'b'.repeat(200),
		});
	});

	it('keeps a blank line at the cut in what opens below', () => {
		const first = 'a'.repeat(200);
		const text = `${first}\n\n${'b'.repeat(200)}`;

		expect(fold_request(text)).toEqual({
			head: first,
			rest: `\n${'b'.repeat(200)}`,
		});
	});

	it('cuts at a space when the only line break is early', () => {
		const text = `Title\n${'word '.repeat(80)}`;
		const { head, rest } = fold_request(text);

		expect(head.length).toBeLessThanOrEqual(280);
		expect(head.endsWith('word')).toBe(true);
		expect(`${head} ${rest}`).toBe(text);
	});

	it('cuts at the limit when there is nowhere better', () => {
		const text = 'x'.repeat(400);

		expect(fold_request(text)).toEqual({
			head: 'x'.repeat(280),
			rest: 'x'.repeat(120),
		});
	});
});

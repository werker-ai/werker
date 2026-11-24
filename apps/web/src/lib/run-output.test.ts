import { describe, expect, it } from 'vitest';
import {
	codemode_parts,
	instruction_parts,
	output_parts,
} from './run-output.js';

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

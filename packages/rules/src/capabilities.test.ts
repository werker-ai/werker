import { unmet_capabilities } from '@werkerai/rules';
import { expect, test } from 'vitest';

test('accepts a program whose capabilities are all available', () => {
	expect(
		unmet_capabilities(
			[{ name: 'classify', version: '1' }],
			[
				{ name: 'classify', version: '1' },
				{ name: 'reason', version: '1' },
			],
		),
	).toEqual([]);
});

test('reports missing and version-mismatched capabilities', () => {
	expect(
		unmet_capabilities(
			[
				{ name: 'classify', version: '1' },
				{ name: 'reason', version: '1' },
			],
			[{ name: 'classify', version: '2' }],
		),
	).toEqual([
		{ name: 'classify', version: '1', available: '2' },
		{ name: 'reason', version: '1' },
	]);
});

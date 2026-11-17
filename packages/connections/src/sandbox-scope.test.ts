import { expect, test } from 'vitest';
import { sandbox_scope } from './sandbox-scope.ts';

test('manual installs keep their existing resource names', () => {
	expect(sandbox_scope(undefined)).toEqual({
		prefix: 'werker',
		run_label: 'werker.run',
	});
});

test('separate installs use separate names and cleanup selectors', () => {
	const first = sandbox_scope('install-a');
	const second = sandbox_scope('install-b');
	expect(first.prefix).not.toBe(second.prefix);
	expect(first.run_label).not.toBe(second.run_label);
	expect(first.run_label).not.toBe(
		sandbox_scope(undefined).run_label,
	);
	expect(sandbox_scope('install-a')).toEqual(first);
});

test('namespace values must be safe Docker names and labels', () => {
	expect(() => sandbox_scope('bad name')).toThrow('Invalid sandbox');
	expect(() => sandbox_scope('x'.repeat(33))).toThrow(
		'Invalid sandbox',
	);
});

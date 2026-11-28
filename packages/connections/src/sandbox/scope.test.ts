import { expect, test } from 'vitest';
import { sandbox_scope } from './scope.ts';

test('manual installs keep their existing resource names', () => {
	const scope = sandbox_scope(undefined);

	expect(scope).toMatchObject({
		prefix: 'werker',
		run_label: 'werker.run',
	});
	expect(scope.sandbox_name('r1')).toBe('werker-run-r1');
});

test('separate installs use separate names and cleanup selectors', () => {
	const first = sandbox_scope('install-a');
	const second = sandbox_scope('install-b');
	expect(first.prefix).not.toBe(second.prefix);
	expect(first.run_label).not.toBe(second.run_label);
	expect(first.run_label).not.toBe(
		sandbox_scope(undefined).run_label,
	);
	expect(first.sandbox_name('r1')).toBe('werker-install-a-run-r1');
});

test('namespace values must be safe Docker names and labels', () => {
	expect(() => sandbox_scope('bad name')).toThrow('Invalid sandbox');
	expect(() => sandbox_scope('x'.repeat(33))).toThrow(
		'Invalid sandbox',
	);
});

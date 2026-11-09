import { is_role, role_can } from '@werkerai/auth';
import { expect, test } from 'vitest';

test('roles hold only their written-out permissions', () => {
	expect(role_can('owner', 'configure:billing')).toBe(true);
	expect(role_can('admin', 'configure:billing')).toBe(false);
	expect(role_can('member', 'run:workflow')).toBe(true);
	expect(role_can('member', 'create:connection')).toBe(false);
	expect(role_can('viewer', 'view:run')).toBe(true);
	expect(role_can('viewer', 'run:workflow')).toBe(false);
});

test('unknown roles hold nothing', () => {
	expect(is_role('operator')).toBe(false);
	expect(role_can('operator', 'view:run')).toBe(false);
});

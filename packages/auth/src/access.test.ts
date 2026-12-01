import {
	can_grant_role,
	is_permission,
	is_role,
	role_can,
} from '@werkerai/auth';
import { expect, test } from 'vitest';

test('roles hold only their written-out permissions', () => {
	expect(role_can('owner', 'configure:billing')).toBe(true);
	expect(role_can('admin', 'configure:billing')).toBe(false);
	expect(role_can('member', 'run:workflow')).toBe(true);
	expect(role_can('member', 'create:connection')).toBe(false);
	expect(role_can('viewer', 'view:run')).toBe(true);
	expect(role_can('viewer', 'run:workflow')).toBe(false);

	for (const role of ['owner', 'admin', 'member'])
		expect(role_can(role, 'update:run')).toBe(true);
	expect(role_can('viewer', 'update:run')).toBe(false);
});

test('unknown roles hold nothing', () => {
	expect(is_role('operator')).toBe(false);
	expect(role_can('operator', 'view:run')).toBe(false);
});

test('a workspace override adds or removes a permission', () => {
	expect(
		role_can('viewer', 'run:workflow', [
			{ permission: 'run:workflow', allowed: true },
		]),
	).toBe(true);
	expect(
		role_can('admin', 'delete:connection', [
			{ permission: 'delete:connection', allowed: false },
		]),
	).toBe(false);
	// Other permissions keep their built-in value.
	expect(
		role_can('admin', 'view:connection', [
			{ permission: 'delete:connection', allowed: false },
		]),
	).toBe(true);
});

test('the owner role ignores overrides', () => {
	expect(
		role_can('owner', 'configure:settings', [
			{ permission: 'configure:settings', allowed: false },
		]),
	).toBe(true);
});

test('roles are granted only at or below your own', () => {
	expect(can_grant_role('admin', 'owner')).toBe(false);
	expect(can_grant_role('admin', 'admin')).toBe(true);
	expect(can_grant_role('owner', 'owner')).toBe(true);
	expect(can_grant_role('member', 'viewer')).toBe(true);
	expect(can_grant_role('viewer', 'member')).toBe(false);
});

test('only written-out permissions exist', () => {
	expect(is_permission('create:member')).toBe(true);
	expect(is_permission('create:run')).toBe(false);
	expect(is_permission('view:member')).toBe(false);
});

import type { AuthPool } from '@werkerai/db';
import type { BetterAuthOptions } from 'better-auth';
import { memoryAdapter } from 'better-auth/adapters/memory';
import { beforeEach, expect, test, vi } from 'vitest';
import { create_auth, type Auth } from './auth.ts';
import {
	add_tenant_member,
	add_user_to_tenant,
	remove_tenant_member,
	set_tenant_name,
	sign_in_tenant,
} from './session.ts';

const empty = () => ({
	user: [],
	session: [],
	account: [],
	verification: [],
	organization: [],
	member: [],
	invitation: [],
});

let rows: ReturnType<typeof empty>;
let auth: Auth;

// Better Auth as it is, but keeping its rows in memory.
vi.mock('better-auth', async (original) => {
	const actual = await original<typeof import('better-auth')>();

	return {
		...actual,
		betterAuth: (options: BetterAuthOptions) =>
			actual.betterAuth({
				...options,
				database: memoryAdapter(rows),
			}),
	};
});

beforeEach(() => {
	rows = empty();
	auth = create_auth({
		// SAFETY: the mock above replaces the pool, so it is never used.
		pool: {} as AuthPool,
		secret: 'a-secret-only-this-test-uses-0123456789',
		base_url: 'http://werker.test',
	});
});

const password = 'a long password';

const operator_add = (email: string, tenant_slug: string) =>
	add_user_to_tenant(auth, {
		email,
		password,
		tenant_slug,
		role: 'member',
	});

const add = (email: string, tenant_id: string) =>
	add_tenant_member(auth, {
		email,
		password,
		tenant_id,
		role: 'member',
	});

/** Makes a tenant with this owner, and gives its ID. */
async function tenant(slug: string, owner: string) {
	const { tenant_id } = await operator_add(owner, slug);

	if (!tenant_id) throw new Error('No tenant was made.');

	return tenant_id;
}

test('someone in another tenant is refused, without naming it', async () => {
	await tenant('first', 'ada@example.test');
	const second = await tenant('second', 'bob@example.test');

	await expect(add('ada@example.test', second)).rejects.toThrow(
		'ada@example.test already has a Werker account. Use another email.',
	);
	expect(rows.member).toHaveLength(2);
});

test('someone already in this tenant is told so', async () => {
	const first = await tenant('first', 'ada@example.test');

	await expect(add('ada@example.test', first)).rejects.toThrow(
		'is already a member',
	);
});

test('someone removed from a tenant can be added to another', async () => {
	const first = await tenant('first', 'ada@example.test');
	const second = await tenant('second', 'bob@example.test');
	const added = await add('cy@example.test', first);

	await remove_tenant_member(auth, first, added.user_id);
	expect(await sign_in_tenant(auth, 'cy@example.test')).toBeNull();
	await add('cy@example.test', second);
	expect(await sign_in_tenant(auth, 'cy@example.test')).toEqual({
		tenant_id: second,
		user_id: added.user_id,
	});
});

test('the operator cannot add someone in another tenant, to an existing or new one', async () => {
	await tenant('first', 'ada@example.test');
	await tenant('second', 'bob@example.test');

	for (const slug of ['first', 'third'])
		await expect(
			operator_add('bob@example.test', slug),
		).rejects.toThrow('Use another email');
	expect(rows.member).toHaveLength(2);
	// No empty tenant is left behind.
	expect(rows.organization).toHaveLength(2);
});

test('the operator adding someone again leaves their membership', async () => {
	await tenant('first', 'ada@example.test');

	expect(
		await operator_add('ada@example.test', 'first'),
	).toMatchObject({ member_added: false, role: 'owner' });
});

test('a tenant is renamed, and is still found by its slug', async () => {
	const first = await tenant('first', 'ada@example.test');
	await tenant('second', 'bob@example.test');

	await set_tenant_name(auth, first, 'Acme');
	expect(rows.organization).toMatchObject([
		{ name: 'Acme', slug: 'first' },
		{ name: 'second', slug: 'second' },
	]);
});

test('accepting an invitation, switching tenant and renaming one are off over HTTP', async () => {
	for (const path of ['accept-invitation', 'set-active', 'update']) {
		const response = await auth.handler(
			new Request(
				`http://werker.test/api/auth/organization/${path}`,
				{
					method: 'POST',
					headers: { 'content-type': 'application/json' },
					body: '{}',
				},
			),
		);

		expect(response.status).toBe(404);
	}
});

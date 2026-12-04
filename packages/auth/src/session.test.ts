import type { AuthPool } from '@werkerai/db';
import type { BetterAuthOptions } from 'better-auth';
import { memoryAdapter } from 'better-auth/adapters/memory';
import { beforeEach, expect, test, vi } from 'vitest';
import { create_auth, type Auth } from './auth.ts';
import {
	find_membership,
	save_member_run_preferences,
} from './membership.ts';
import {
	add_user_to_workspace,
	add_workspace_member,
	remove_workspace_member,
	set_workspace_name,
	sign_in_workspace,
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

const operator_add = (email: string, workspace_slug: string) =>
	add_user_to_workspace(auth, {
		email,
		password,
		workspace_slug,
		role: 'member',
	});

const add = (email: string, workspace_id: string) =>
	add_workspace_member(auth, {
		email,
		password,
		workspace_id,
		role: 'member',
	});

/** Makes a workspace with this owner, and gives its ID. */
async function workspace(slug: string, owner: string) {
	const { workspace_id } = await operator_add(owner, slug);

	if (!workspace_id) throw new Error('No workspace was made.');

	return workspace_id;
}

test('personal preferences follow the membership, not other members or a later workspace', async () => {
	const first = await workspace('first', 'owner@example.test');
	const second = await workspace('second', 'other@example.test');
	const alice = await add('alice@example.test', first);
	const bob = await add('bob@example.test', first);

	const preferences = {
		new_run_model: 'a/one',
		new_planning_model: 'run',
		hide_dictation: true,
	};

	await save_member_run_preferences(
		auth,
		alice.user_id,
		first,
		preferences,
	);
	expect(
		(await find_membership(auth, alice.user_id))?.run_preferences,
	).toEqual(preferences);
	expect(
		(await find_membership(auth, bob.user_id))?.run_preferences,
	).toBeUndefined();
	await remove_workspace_member(auth, first, alice.user_id);
	await add('alice@example.test', second);
	expect(
		(await find_membership(auth, alice.user_id))?.run_preferences,
	).toBeUndefined();
});

test('someone in another workspace is refused, without naming it', async () => {
	await workspace('first', 'ada@example.test');
	const second = await workspace('second', 'bob@example.test');

	await expect(add('ada@example.test', second)).rejects.toThrow(
		'ada@example.test already has a Werker account. Use another email.',
	);
	expect(rows.member).toHaveLength(2);
});

test('someone already in this workspace is told so', async () => {
	const first = await workspace('first', 'ada@example.test');

	await expect(add('ada@example.test', first)).rejects.toThrow(
		'is already a member',
	);
});

test('someone removed from a workspace can be added to another', async () => {
	const first = await workspace('first', 'ada@example.test');
	const second = await workspace('second', 'bob@example.test');
	const added = await add('cy@example.test', first);

	await remove_workspace_member(auth, first, added.user_id);
	expect(await sign_in_workspace(auth, 'cy@example.test')).toBeNull();
	await add('cy@example.test', second);
	expect(await sign_in_workspace(auth, 'cy@example.test')).toEqual({
		workspace_id: second,
		user_id: added.user_id,
	});
});

test('the operator cannot add someone in another workspace, to an existing or new one', async () => {
	await workspace('first', 'ada@example.test');
	await workspace('second', 'bob@example.test');

	for (const slug of ['first', 'third'])
		await expect(
			operator_add('bob@example.test', slug),
		).rejects.toThrow('Use another email');
	expect(rows.member).toHaveLength(2);
	// No empty workspace is left behind.
	expect(rows.organization).toHaveLength(2);
});

test('the operator adding someone again leaves their membership', async () => {
	await workspace('first', 'ada@example.test');

	expect(
		await operator_add('ada@example.test', 'first'),
	).toMatchObject({ member_added: false, role: 'owner' });
});

test('a workspace is renamed, and is still found by its slug', async () => {
	const first = await workspace('first', 'ada@example.test');
	await workspace('second', 'bob@example.test');

	await set_workspace_name(auth, first, 'Acme');
	expect(rows.organization).toMatchObject([
		{ name: 'Acme', slug: 'first' },
		{ name: 'second', slug: 'second' },
	]);
});

test('accepting an invitation, leaving, switching workspace and renaming one are off over HTTP', async () => {
	for (const path of [
		'accept-invitation',
		'leave',
		'set-active',
		'update',
	]) {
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

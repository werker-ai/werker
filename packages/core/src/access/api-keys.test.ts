import * as auth_api from '@werkerai/auth';
import * as db_api from '@werkerai/db';
import type { Membership } from '@werkerai/domain';
import { createHash } from 'node:crypto';
import { beforeEach, expect, test, vi } from 'vitest';
import type { Auth } from './access.ts';
import {
	bearer_key,
	check_api_key,
	create_api_key,
	list_member_api_keys,
	revoke_member_api_key,
	revoke_own_api_key,
} from './api-keys.ts';
import type { Database } from '../database.ts';

vi.mock('@werkerai/auth', async (original) => ({
	...(await original<typeof import('@werkerai/auth')>()),
	find_membership: vi.fn(),
	list_member_ids: vi.fn(),
	list_workspace_members: vi.fn(),
}));

vi.mock('@werkerai/db', async (original) => ({
	...(await original<typeof import('@werkerai/db')>()),
	delete_api_key: vi.fn(),
	find_api_key: vi.fn(),
	insert_api_key: vi.fn(),
	list_api_keys: vi.fn(),
	list_role_overrides: vi.fn(),
	touch_api_key: vi.fn(),
}));

// SAFETY: auth and db are mocked, so these are only handed on.
const auth = {} as Auth;

// SAFETY: as above.
const db = {} as Database;

const key_id = '00000000-0000-4000-8000-000000000001';

const membership: Membership = {
	workspace_id: 'workspace-a',
	workspace_name: 'One',
	role: 'member',
};

const owner = { id: 'user-id', membership };

const row = {
	id: key_id,
	member_id: 'member-id',
	name: 'Laptop',
	key_start: 'wk_abcdef',
	can_write: true,
	can_answer: false,
	expires_at: '2027-01-01',
	last_used_at: null,
	created_at: '2026-12-01',
};

const asked = {
	name: ' Laptop ',
	can_write: true,
	can_answer: false,
	days: 90,
} as const;

beforeEach(() => {
	vi.resetAllMocks();
	vi.mocked(auth_api.list_member_ids).mockResolvedValue(
		new Map([
			['user-id', 'member-id'],
			['other-id', 'other-member'],
		]),
	);
	vi.mocked(db_api.insert_api_key).mockResolvedValue(row);
	vi.mocked(db_api.list_role_overrides).mockResolvedValue([]);
});

test('a key is shown once: only its hash and first characters are stored', async () => {
	const { key, api_key } = await create_api_key(
		auth,
		db,
		owner,
		asked,
	);

	expect(key).toMatch(/^wk_[\w-]{43}$/);

	const stored = vi.mocked(db_api.insert_api_key).mock.calls[0]?.[2];

	expect(stored).toMatchObject({
		member_id: 'member-id',
		name: 'Laptop',
		key_hash: createHash('sha256').update(key).digest('hex'),
		key_start: key.slice(0, 9),
		days: 90,
	});
	expect(JSON.stringify(stored)).not.toContain(key);
	expect(api_key).not.toHaveProperty('member_id');
});

test('two keys are never the same', async () => {
	const first = await create_api_key(auth, db, owner, asked);
	const second = await create_api_key(auth, db, owner, asked);

	expect(first.key).not.toBe(second.key);
});

test.each([
	{ ...asked, name: ' ' },
	{ ...asked, name: 'n'.repeat(61) },
	{ ...asked, can_write: false, can_answer: true },
])('a key that makes no sense is refused', async (input) => {
	await expect(
		create_api_key(auth, db, owner, input),
	).rejects.toThrow(TypeError);
	expect(db_api.insert_api_key).not.toHaveBeenCalled();
});

const sent = `wk_${'a'.repeat(43)}`;

const found = {
	id: key_id,
	workspace_id: 'workspace-a',
	can_write: true,
	can_answer: false,
	user_id: 'user-id',
	email: 'ada@example.test',
	role: 'member',
};

test('a usable key acts as its owner, with their role as it is now', async () => {
	vi.mocked(db_api.find_api_key).mockResolvedValue(found);
	vi.mocked(auth_api.find_membership).mockResolvedValue({
		...membership,
		role: 'viewer',
	});

	const holder = await check_api_key(auth, db, sent);

	expect(holder).toMatchObject({
		user_id: 'user-id',
		membership: { role: 'viewer', overrides: [] },
		key: { start: 'wk_aaaaaa', can_write: true },
	});
	expect(db_api.touch_api_key).toHaveBeenCalledWith(
		db,
		'workspace-a',
		key_id,
	);
});

test.each([undefined, '', 'wk_short', `sk_${'a'.repeat(43)}`])(
	'%j is refused without asking the database',
	async (key) => {
		expect(await check_api_key(auth, db, key)).toBeNull();
		expect(db_api.find_api_key).not.toHaveBeenCalled();
	},
);

test('an unknown key, and one whose owner has left, are refused', async () => {
	expect(await check_api_key(auth, db, sent)).toBeNull();

	vi.mocked(db_api.find_api_key).mockResolvedValue(found);
	vi.mocked(auth_api.find_membership).mockResolvedValue(null);
	expect(await check_api_key(auth, db, sent)).toBeNull();

	vi.mocked(auth_api.find_membership).mockResolvedValue({
		...membership,
		workspace_id: 'workspace-b',
	});
	expect(await check_api_key(auth, db, sent)).toBeNull();
	expect(db_api.touch_api_key).not.toHaveBeenCalled();
});

test('a database failure is thrown, not read as a refused key', async () => {
	vi.mocked(db_api.find_api_key).mockRejectedValue(new Error('down'));
	await expect(check_api_key(auth, db, sent)).rejects.toThrow('down');
});

test('a key is read from a bearer header only', () => {
	expect(
		bearer_key(new Headers({ authorization: `Bearer ${sent}` })),
	).toBe(sent);
	expect(
		bearer_key(new Headers({ authorization: `Basic ${sent}` })),
	).toBeUndefined();
	expect(bearer_key(new Headers())).toBeUndefined();
});

const members = [
	{
		user_id: 'user-id',
		email: 'ada@example.test',
		role: 'member',
		joined_at: '2026-01-01',
	},
	{
		user_id: 'other-id',
		email: 'bo@example.test',
		role: 'owner',
		joined_at: '2026-01-01',
	},
] as const;

test('only someone who may change members sees their keys', async () => {
	vi.mocked(auth_api.list_workspace_members).mockResolvedValue([
		...members,
	]);
	vi.mocked(db_api.list_api_keys).mockResolvedValue([row]);

	expect(await list_member_api_keys(auth, db, membership)).toEqual(
		[],
	);

	const [seen] = await list_member_api_keys(auth, db, {
		...membership,
		role: 'admin',
	});

	expect(seen).toMatchObject({
		email: 'ada@example.test',
		name: 'Laptop',
	});
});

test('a member revokes only their own keys', async () => {
	await revoke_own_api_key(auth, db, owner, key_id);
	expect(db_api.delete_api_key).toHaveBeenCalledWith(
		db,
		'workspace-a',
		'member-id',
		key_id,
	);
	expect(
		await revoke_own_api_key(auth, db, owner, 'not-an-id'),
	).toBeUndefined();
});

test('an admin revokes a member’s key, but not an owner’s', async () => {
	vi.mocked(auth_api.list_workspace_members).mockResolvedValue([
		...members,
	]);

	const admin = {
		id: 'admin-id',
		membership: { ...membership, role: 'admin' as const },
	};

	await revoke_member_api_key(auth, db, admin, {
		user_id: 'user-id',
		key_id,
	});
	expect(db_api.delete_api_key).toHaveBeenCalledOnce();

	await expect(
		revoke_member_api_key(auth, db, admin, {
			user_id: 'other-id',
			key_id,
		}),
	).rejects.toThrow('You cannot change bo@example.test.');
	expect(db_api.delete_api_key).toHaveBeenCalledOnce();
});

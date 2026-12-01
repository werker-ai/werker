import { randomUUID } from 'node:crypto';
import type pg from 'pg';
import { expect } from 'vitest';
import { pg_test, test_database } from './testing.ts';

async function workspace(owner: pg.Pool) {
	const id = randomUUID();

	await owner.query(
		`INSERT INTO auth.organization (id, name, slug, "createdAt")
		 VALUES ($1::uuid, 'One', $1::text, now())`,
		[id],
	);

	return id;
}

async function member(owner: pg.Pool, workspace_id: string) {
	const user_id = randomUUID();

	await owner.query(
		`INSERT INTO auth."user" (id, name, email, "emailVerified")
		 VALUES ($1::uuid, 'Ada', $1::text || '@example.test', false)`,
		[user_id],
	);

	const { rows } = await owner.query<{ id: string }>(
		`INSERT INTO auth.member
		 ("organizationId", "userId", role, "createdAt")
		 VALUES ($1, $2, 'viewer', now()) RETURNING id`,
		[workspace_id, user_id],
	);

	return { id: rows[0]!.id, user_id };
}

/** Two workspaces, a member of the first, and a key of theirs. */
async function setup() {
	const database = await test_database();
	const { owner, db } = database;
	const first = await workspace(owner);
	const second = await workspace(owner);
	const ada = await member(owner, first);

	// As the app writes it: with row-level security, in its workspace.
	await db.with_workspace(first, (client) =>
		client.query(
			`INSERT INTO api_keys
			 (workspace_id, member_id, name, key_hash, key_start,
			  can_write, expires_at)
			 VALUES ($1, $2, 'Laptop', 'hash', 'wk_1', true,
			         now() + interval '1 day')`,
			[first, ada.id],
		),
	);

	const find = async (hash = 'hash') =>
		(await db.query('SELECT * FROM find_api_key($1)', [hash])).rows;

	const keys = async (workspace_id: string) =>
		(
			await db.with_workspace(workspace_id, (client) =>
				client.query('SELECT id FROM api_keys'),
			)
		).rows;

	return { ...database, first, second, ada, find, keys };
}

pg_test(
	'a hash finds its key and whose it is, never the hash',
	async () => {
		const { drop, first, ada, find } = await setup();

		try {
			expect(await find()).toEqual([
				{
					id: expect.any(String),
					workspace_id: first,
					can_write: true,
					can_answer: false,
					user_id: ada.user_id,
					email: `${ada.user_id}@example.test`,
					role: 'viewer',
				},
			]);
			expect(await find('another')).toEqual([]);
		} finally {
			await drop();
		}
	},
	30_000,
);

pg_test(
	'an expired key finds nothing',
	async () => {
		const { owner, drop, find } = await setup();

		try {
			await owner.query('UPDATE api_keys SET expires_at = now()');
			expect(await find()).toEqual([]);
		} finally {
			await drop();
		}
	},
	30_000,
);

pg_test(
	'a banned owner finds nothing, until the ban has passed',
	async () => {
		const { owner, drop, find } = await setup();

		const ban = (until: string | null) =>
			owner.query(
				`UPDATE auth."user"
				 SET banned = true, "banExpires" = now() + $1::interval`,
				[until],
			);

		try {
			await ban(null);
			expect(await find()).toEqual([]);
			await ban('1 day');
			expect(await find()).toEqual([]);
			await ban('-1 day');
			expect(await find()).toHaveLength(1);
		} finally {
			await drop();
		}
	},
	30_000,
);

pg_test(
	'a key naming a member of another workspace finds nothing',
	async () => {
		const { owner, db, drop, first, second, find } = await setup();

		try {
			const bob = await member(owner, second);

			// The foreign key allows it; the lookup does not.
			await db.with_workspace(first, (client) =>
				client.query(
					`INSERT INTO api_keys
					 (workspace_id, member_id, name, key_hash, key_start,
					  expires_at)
					 VALUES ($1, $2, 'Other', 'other', 'wk_2',
					         now() + interval '1 day')`,
					[first, bob.id],
				),
			);
			expect(await find('other')).toEqual([]);
		} finally {
			await drop();
		}
	},
	30_000,
);

pg_test(
	'removing the member deletes their keys',
	async () => {
		const { owner, drop, first, ada, find, keys } = await setup();

		try {
			// As Better Auth's role, which has no access to api_keys.
			const client = await owner.connect();

			try {
				await client.query('SET ROLE werker_auth');
				await client.query('DELETE FROM auth.member WHERE id = $1', [
					ada.id,
				]);
			} finally {
				await client.query('RESET ROLE');
				client.release();
			}

			expect(await keys(first)).toEqual([]);
			expect(await find()).toEqual([]);
		} finally {
			await drop();
		}
	},
	30_000,
);

pg_test(
	'another workspace cannot read a key, and the app changes only when it was used',
	async () => {
		const { db, drop, first, second, keys } = await setup();

		const change = (set: string) =>
			db.with_workspace(first, (client) =>
				client.query(`UPDATE api_keys SET ${set}`),
			);

		try {
			expect(await keys(first)).toHaveLength(1);
			expect(await keys(second)).toEqual([]);
			await change('last_used_at = now()');
			await expect(change('can_answer = true')).rejects.toThrow(
				'permission denied',
			);
		} finally {
			await drop();
		}
	},
	30_000,
);

import { randomUUID } from 'node:crypto';
import { expect } from 'vitest';
import { pg_test, test_database } from '../testing.ts';

pg_test(
	'a user cannot be a member of a second workspace',
	async () => {
		const { owner, drop } = await test_database();

		try {
			const [first, second, user] = [
				randomUUID(),
				randomUUID(),
				randomUUID(),
			];

			for (const workspace of [first, second])
				await owner.query(
					`INSERT INTO auth.organization (id, name, slug, "createdAt")
					 VALUES ($1::uuid, 'One', $1::text, now())`,
					[workspace],
				);

			await owner.query(
				`INSERT INTO auth."user" (id, name, email, "emailVerified")
				 VALUES ($1, 'Ada', 'ada@example.test', false)`,
				[user],
			);

			const join = (workspace: string) =>
				owner.query(
					`INSERT INTO auth.member
					 ("organizationId", "userId", role, "createdAt")
					 VALUES ($1, $2, 'member', now())`,
					[workspace, user],
				);

			await join(first);
			await expect(join(second)).rejects.toMatchObject({
				code: '23505',
				constraint: 'member_userId_idx',
			});

			// Once removed from the first, they may join another.
			await owner.query(
				'DELETE FROM auth.member WHERE "userId" = $1',
				[user],
			);
			await join(second);
		} finally {
			await drop();
		}
	},
	30_000,
);

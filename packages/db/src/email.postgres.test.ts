import type { EmailSettings } from '@werkerai/domain';
import { expect } from 'vitest';
import {
	claim_next_email,
	finish_email,
	queue_email,
	read_email_server,
	read_email_settings,
	read_email_status,
	remove_email_settings,
	save_email_settings,
} from './email.ts';
import { pg_test, test_database } from './testing.ts';

const settings: EmailSettings = {
	host: 'smtp.example.com',
	port: 465,
	security: 'tls',
	username: 'someone',
	from_name: 'Werker',
	from_address: 'noreply@example.com',
};

const email = {
	to: 'ana@example.com',
	subject: 'Hello',
	body: 'Words',
	max_attempts: 2,
};

pg_test(
	'a stored password is kept only for the server and username it was entered for',
	async () => {
		const { db, drop } = await test_database();

		try {
			expect(await read_email_settings(db)).toBeNull();
			expect(await save_email_settings(db, settings, null)).toBe(
				false,
			);
			expect(await save_email_settings(db, settings, 'sealed')).toBe(
				true,
			);

			const renamed = { ...settings, from_name: 'Other' };

			expect(await save_email_settings(db, renamed, null)).toBe(true);
			expect(await read_email_server(db)).toEqual({
				...renamed,
				password: 'sealed',
			});

			for (const moved of [
				{ ...settings, host: 'smtp.elsewhere.com' },
				{ ...settings, username: 'other' },
			])
				expect(await save_email_settings(db, moved, null)).toBe(
					false,
				);
			expect(await read_email_settings(db)).toEqual(renamed);

			await remove_email_settings(db);
			expect(await read_email_settings(db)).toBeNull();
		} finally {
			await drop();
		}
	},
	30_000,
);

pg_test(
	'an email is claimed once, tried again after a wait, and emptied when sent',
	async () => {
		const { db, owner, drop } = await test_database();

		try {
			const id = await queue_email(db, email);

			const claims = await Promise.all([
				claim_next_email(db, '1 minute'),
				claim_next_email(db, '1 minute'),
			]);

			const [first] = claims.filter((claim) => claim !== null);

			expect(claims.filter(Boolean)).toHaveLength(1);
			expect(first).toEqual({ ...email, id, attempt: 1 });

			if (!first) return;

			await finish_email(db, first, 'Busy.', '1 hour');
			expect(await read_email_status(db, id)).toEqual({
				status: 'queued',
				error: 'Busy.',
			});
			expect(await claim_next_email(db, '1 minute')).toBeNull();

			await owner.query('UPDATE emails SET send_after = now()');
			const second = await claim_next_email(db, '1 minute');

			expect(second?.attempt).toBe(2);
			// The first attempt's late answer changes nothing.
			await finish_email(db, first, 'Late.', null);
			expect((await read_email_status(db, id))?.status).toBe(
				'sending',
			);

			if (second) await finish_email(db, second, null, null);
			expect(await read_email_status(db, id)).toEqual({
				status: 'sent',
				error: null,
			});

			const { rows } = await owner.query<{ body: string }>(
				'SELECT body FROM emails',
			);

			expect(rows).toEqual([{ body: '' }]);
		} finally {
			await drop();
		}
	},
	30_000,
);

pg_test(
	'an email whose worker died is claimed again until its attempts run out',
	async () => {
		const { db, owner, drop } = await test_database();

		try {
			const id = await queue_email(db, email);

			const expire = () =>
				owner.query(
					"UPDATE emails SET lease_until = now() - interval '1 second'",
				);

			expect((await claim_next_email(db, '1 minute'))?.attempt).toBe(
				1,
			);
			await expire();
			expect((await claim_next_email(db, '1 minute'))?.attempt).toBe(
				2,
			);
			await expire();
			expect(await claim_next_email(db, '1 minute')).toBeNull();
			expect((await read_email_status(db, id))?.status).toBe(
				'failed',
			);
		} finally {
			await drop();
		}
	},
	30_000,
);

pg_test(
	'the app role cannot read the emails',
	async () => {
		const { db, drop } = await test_database();

		try {
			await queue_email(db, email);
			await expect(
				db.query('SELECT to_address FROM emails'),
			).rejects.toThrow(/permission denied/);
		} finally {
			await drop();
		}
	},
	30_000,
);

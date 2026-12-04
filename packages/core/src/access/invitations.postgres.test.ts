import {
	claim_next_email,
	finish_email,
	save_email_settings,
} from '@werkerai/db';
import { pg_test, test_database } from '@werkerai/db/testing';
import { randomUUID } from 'node:crypto';
import { expect } from 'vitest';
import {
	add_member,
	add_user_to_workspace,
	connect_auth,
	sign_in_email,
} from './access.ts';
import {
	accept_invitation,
	cancel_invitation,
	invitation_admin,
	issue_invitation,
	preview_invitation,
} from './invitations.ts';

pg_test(
	'manual add without mail, then queue, replace and claim a scoped invitation once',
	async () => {
		const { db, app_url, drop } = await test_database();
		const url = new URL(app_url);
		url.username = 'werker_auth';
		url.password = 'werker_auth';
		url.searchParams.set('options', '-c search_path=auth');
		const origin = 'http://localhost:5231';

		const { auth, pool, close } = connect_auth({
			url: url.href,
			secret: randomUUID(),
			base_url: origin,
		});

		try {
			const password = randomUUID();

			const creator = await add_user_to_workspace(auth, {
				workspace_slug: 'test',
				role: 'owner',
				email: 'owner@example.test',
				password,
			});

			const actor = {
				workspace_name: 'test',
				workspace_id: creator.workspace_id!,
				role: 'owner' as const,
			};

			const admin = () => invitation_admin(pool, db, actor);
			const target = { email: 'new@example.test', role: 'member' };

			const send = (input: typeof target | { id: string }) =>
				issue_invitation(pool, db, actor, creator.user_id, input, {
					origin,
					words: (_, url) => ({
						subject: 'Join',
						heading: 'Join',
						paragraphs: [],
						action: { label: 'Accept', url },
					}),
				});

			expect(await admin()).toEqual({
				email_enabled: false,
				pending: [],
			});
			await expect(send(target)).rejects.toThrow('not set up');
			expect(
				await add_member(auth, actor, {
					email: 'manual@example.test',
					role: 'viewer',
					password,
				}),
			).toMatchObject({ user_created: true });
			await save_email_settings(
				db,
				{
					host: 'mail.example.test',
					port: 465,
					security: 'tls',
					username: 'mailer',
					from_name: 'Test',
					from_address: 'noreply@example.test',
				},
				'sealed',
			);
			await send(target);
			const pending = (await admin()).pending[0];
			expect(pending.delivery).toBe('queued');

			const claim = async () => {
				const email = await claim_next_email(db, '1 minute');

				if (!email) throw new Error('missing queued email');

				return {
					email,
					token: new URL(
						email.body.split('\n').at(-1)!,
					).searchParams.get('token')!,
				};
			};

			const first = await claim();
			await finish_email(db, first.email, 'Quota reached', null);
			expect((await admin()).pending[0].delivery).toBe('failed');
			await send({ id: pending.id });
			expect(await preview_invitation(pool, first.token)).toBeNull();
			const replacement = await claim();

			const accept = () =>
				accept_invitation(
					pool,
					db,
					auth,
					replacement.token,
					null,
					password,
				);

			expect(
				await preview_invitation(pool, replacement.token),
			).toMatchObject({ email: target.email, existing: false });
			await expect(
				accept_invitation(
					pool,
					db,
					auth,
					replacement.token,
					creator.user_id,
					password,
				),
			).rejects.toThrow('invited account');
			const attempts = await Promise.allSettled([accept(), accept()]);
			expect(attempts.map((a) => a.status).sort()).toEqual([
				'fulfilled',
				'rejected',
			]);
			expect(
				await sign_in_email(auth, new Headers(), {
					email: target.email,
					password,
				}),
			).not.toBeNull();
			expect((await admin()).pending).toEqual([]);
			await send({ ...target, email: 'cancel@example.test' });
			const canceled = await claim();
			await cancel_invitation(
				pool,
				actor,
				(await admin()).pending[0].id,
			);
			expect(
				await preview_invitation(pool, canceled.token),
			).toBeNull();
		} finally {
			await close();
			await drop();
		}
	},
	30000,
);

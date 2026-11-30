import type { EmailSettings } from '@werkerai/domain';
import { expect, test } from 'vitest';
import { email_problem, smtp_message, smtp_options } from './smtp.ts';

const settings: EmailSettings = {
	host: 'smtp.example.com',
	port: 587,
	security: 'starttls',
	username: 'someone',
	from_name: 'Werker',
	from_address: 'noreply@mail.example.com',
};

test('the connection is always encrypted', () => {
	const server = { ...settings, password: 'private-fixture' };

	expect(smtp_options(server)).toMatchObject({
		secure: false,
		requireTLS: true,
	});
	expect(
		smtp_options({ ...server, security: 'tls', port: 465 }),
	).toMatchObject({ secure: true, requireTLS: false });
	expect(smtp_options(server)).not.toHaveProperty('tls');
});

test('every attempt at an email carries the same ID', () => {
	const email = {
		id: 'abc',
		to: 'ana@example.com',
		subject: 'Hello',
		body: 'Words',
		max_attempts: 3,
	};

	const first = smtp_message(settings, { ...email, attempt: 1 });

	expect(first).toMatchObject({
		messageId: '<abc@mail.example.com>',
		headers: { 'Resend-Idempotency-Key': 'abc' },
	});
	expect(smtp_message(settings, { ...email, attempt: 2 })).toEqual(
		first,
	);
});

test('a problem is in our words, and says whether to try again', () => {
	const problem = (cause: { code?: string; responseCode?: number }) =>
		email_problem(
			Object.assign(new Error('private upstream text'), cause),
			settings,
		);

	expect(problem({ code: 'EAUTH', responseCode: 535 }).retry).toBe(
		false,
	);
	expect(
		problem({ code: 'EENVELOPE', responseCode: 550 }).retry,
	).toBe(false);
	expect(
		problem({ code: 'EENVELOPE', responseCode: 451 }).retry,
	).toBe(true);
	expect(problem({ code: 'ETIMEDOUT' }).retry).toBe(true);

	for (const cause of [{ code: 'EAUTH' }, { responseCode: 554 }, {}])
		expect(problem(cause).message).not.toContain('upstream');
});

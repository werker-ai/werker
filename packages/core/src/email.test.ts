import type { EmailSettings } from '@werkerai/domain';
import { expect, test } from 'vitest';
import { check_email_settings } from './email.ts';

const settings: EmailSettings = {
	host: ' SMTP.example.com ',
	port: 465,
	security: 'tls',
	username: ' someone ',
	from_name: ' Werker ',
	from_address: ' noreply@mail.example.com ',
};

test('cleans the settings', () => {
	expect(check_email_settings(settings)).toEqual({
		host: 'smtp.example.com',
		port: 465,
		security: 'tls',
		username: 'someone',
		from_name: 'Werker',
		from_address: 'noreply@mail.example.com',
	});
});

test('refuses values that cannot work or would change the headers', () => {
	for (const wrong of [
		{ host: 'smtp://example.com' },
		{ host: 'localhost' },
		{ port: 0 },
		{ username: ' ' },
		{ from_address: 'noreply' },
		{ from_address: 'a@example.com,b@example.com' },
		{ from_name: 'Werker\r\nBcc: someone' },
	])
		expect(
			() => check_email_settings({ ...settings, ...wrong }),
			JSON.stringify(wrong),
		).toThrow(TypeError);
});

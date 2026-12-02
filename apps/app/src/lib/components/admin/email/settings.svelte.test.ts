import {
	get_email_settings,
	save_email_settings,
	send_test_email,
} from '#lib/remote/email.remote.js';
import { beforeEach, expect, test, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import EmailSettings from './settings.svelte';

vi.mock('#lib/remote/email.remote.js', () => ({
	get_email_settings: vi.fn(),
	save_email_settings: vi.fn(),
	remove_email_settings: vi.fn(),
	send_test_email: vi.fn(),
}));

const saved = {
	host: 'smtp.resend.com',
	port: 465,
	security: 'tls',
	username: 'resend',
	from_name: 'Werker',
	from_address: 'noreply@example.com',
} as const;

beforeEach(() => {
	vi.clearAllMocks();
	vi.mocked(save_email_settings).mockResolvedValue(undefined);
});

test('setting up Resend asks only for the key and the sender', async () => {
	vi.mocked(get_email_settings).mockResolvedValue(null);
	await render(EmailSettings, { email: 'ana@example.com' });

	const save = page.getByRole('button', { name: 'Save' });

	await expect.element(save).toBeDisabled();
	await page.getByLabelText('Password or API key').fill('fixture');
	await page
		.getByLabelText('Sender address')
		.fill('noreply@example.com');
	await save.click();

	expect(save_email_settings).toHaveBeenCalledWith({
		...saved,
		password: 'fixture',
	});
});

test('a test email that fails shows why', async () => {
	vi.mocked(get_email_settings).mockResolvedValue(saved);
	vi.mocked(send_test_email).mockRejectedValue(
		new Error('Not accepted.'),
	);
	await render(EmailSettings, { email: 'ana@example.com' });
	await page.getByRole('button', { name: 'Send test' }).click();

	expect(send_test_email).toHaveBeenCalledWith('ana@example.com');
	await expect.element(page.getByRole('alert')).toBeVisible();
});

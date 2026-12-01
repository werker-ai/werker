import { link_days, token_in } from '#lib/waiting-list.ts';
import {
	afterEach,
	beforeAll,
	beforeEach,
	expect,
	test,
	vi,
} from 'vitest';

const env = vi.hoisted(() => ({
	RESEND_API_KEY: 'send',
	RESEND_CONTACTS_KEY: 'contacts',
	RESEND_USE_SEGMENT: 'use-segment',
	RESEND_HOST_SEGMENT: 'host-segment',
}));

const resend = vi.hoisted(() => ({
	send_email: vi.fn(),
	add_contact: vi.fn(),
}));

vi.mock('$app/env', () => ({ dev: false }));

vi.mock('$app/env/private', () => env);

vi.mock('./resend.ts', () => resend);

/** A fresh copy, with its own limit and the settings as they are now. */
const load = async () => {
	vi.resetModules();

	return import('./waiting-list.ts');
};

const emailed_token = () => {
	const text: string = resend.send_email.mock.lastCall?.[1].text;
	const [url = ''] = /https:\S+/.exec(text) ?? [];

	return token_in(new URL(url).hash) ?? '';
};

// The first load compiles what it imports, which on a busy machine took
// longer than a test may; a test that timed out went on into the next.
beforeAll(load, 30_000);

beforeEach(() => {
	env.RESEND_API_KEY = 'send';
	resend.send_email.mockReset().mockResolvedValue(undefined);
	resend.add_contact.mockReset().mockResolvedValue(undefined);
	vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
});

test('the emailed link adds the address to the segment picked', async () => {
	const list = await load();

	expect(
		await list.join_waiting_list(' Ana@Example.com ', 'host'),
	).toBe('joined');
	expect(resend.add_contact).not.toHaveBeenCalled();
	expect(await list.confirm_waiting_list(emailed_token())).toBe(
		'done',
	);
	expect(resend.add_contact).toHaveBeenCalledWith(
		'contacts',
		'ana@example.com',
		'host-segment',
	);
});

test('asking again at once says joined and sends nothing', async () => {
	const list = await load();

	await list.join_waiting_list('ana@example.com', 'use');
	expect(await list.join_waiting_list('ana@example.com', 'use')).toBe(
		'joined',
	);
	expect(resend.send_email).toHaveBeenCalledOnce();
});

test('an email that fails can be asked for again', async () => {
	const list = await load();

	resend.send_email.mockRejectedValueOnce(new Error('refused'));
	expect(await list.join_waiting_list('ana@example.com', 'use')).toBe(
		'failed',
	);
	expect(await list.join_waiting_list('ana@example.com', 'use')).toBe(
		'joined',
	);
});

test('an old link and a failure to add are told apart', async () => {
	const list = await load();

	await list.join_waiting_list('ana@example.com', 'use');
	resend.add_contact.mockRejectedValueOnce(new Error('refused'));
	expect(await list.confirm_waiting_list(emailed_token())).toBe(
		'failed',
	);
	vi.useFakeTimers({ now: Date.now() + link_days * 86_400_000 + 1 });
	expect(await list.confirm_waiting_list(emailed_token())).toBe(
		'old_link',
	);
});

test('without its settings it is closed, for joining and confirming', async () => {
	env.RESEND_API_KEY = '';
	const list = await load();

	expect(await list.join_waiting_list('ana@example.com', 'use')).toBe(
		'closed',
	);
	expect(await list.confirm_waiting_list('token')).toBe('closed');
});

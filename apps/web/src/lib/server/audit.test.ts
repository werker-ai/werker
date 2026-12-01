import { beforeEach, expect, test, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
	record: vi.fn(),
	current_user: vi.fn(),
	sign_in_workspace: vi.fn(),
	// The request's signed-in user, set per test.
	user: vi.fn(),
}));

vi.mock('$app/server', () => ({
	getRequestEvent: () => ({
		request: { headers: new Headers({ cookie: 'old=1' }) },
		locals: { user: mocks.user() },
	}),
}));

vi.mock('#lib/server/db.js', () => ({ db: {}, auth: () => ({}) }));

vi.mock('@werkerai/core', () => ({
	record_action: mocks.record,
	current_user: mocks.current_user,
	sign_in_workspace: mocks.sign_in_workspace,
}));

import {
	audit_rerun,
	audit_sign_in,
	audit_sign_out,
} from './audit.js';

const user = {
	id: 'user-id',
	email: 'ada@example.test',
	membership: { workspace_id: 'workspace-b' },
};

beforeEach(() => {
	vi.clearAllMocks();
	mocks.user.mockReturnValue(null);
});

test('a sign-in is recorded in their workspace', async () => {
	mocks.current_user.mockResolvedValue(user);
	await audit_sign_in('ada@example.test', [
		{ name: 'session', value: 'new', options: { path: '/' } },
	]);
	// The new session is read, not the request's old cookie.
	const headers: Headers = mocks.current_user.mock.calls[0]?.[2];
	expect(headers.get('cookie')).toBe('session=new');
	expect(mocks.record).toHaveBeenCalledWith(
		{},
		'workspace-b',
		{ user_id: 'user-id', email: 'ada@example.test' },
		expect.objectContaining({
			action: 'session.signed_in',
			entities: [
				{
					type: 'member',
					id: 'user-id',
					label: 'ada@example.test',
					role: 'primary',
				},
			],
		}),
	);
});

test('a failed sign-in is a warning in the workspace of the email, without the password', async () => {
	mocks.sign_in_workspace.mockResolvedValue({
		workspace_id: 'workspace-a',
		user_id: 'user-id',
	});
	await audit_sign_in('ada@example.test', null);
	expect(mocks.record).toHaveBeenCalledWith(
		{},
		'workspace-a',
		{ user_id: null, email: 'ada@example.test' },
		{
			action: 'session.sign_in_failed',
			level: 'warning',
			message: 'A sign-in as ada@example.test failed.',
			entities: [
				{
					type: 'member',
					id: 'user-id',
					label: 'ada@example.test',
					role: 'primary',
				},
			],
		},
	);
});

test('a failed sign-in with an email nobody has is not recorded', async () => {
	mocks.sign_in_workspace.mockResolvedValue(null);
	await audit_sign_in('nobody@example.test', null);
	expect(mocks.record).not.toHaveBeenCalled();
});

test('a sign-out is recorded in their workspace', async () => {
	mocks.user.mockReturnValue(user);
	await audit_sign_out();
	expect(mocks.record).toHaveBeenCalledWith(
		{},
		'workspace-b',
		{ user_id: 'user-id', email: 'ada@example.test' },
		expect.objectContaining({ action: 'session.signed_out' }),
	);
});

test('a rerun is a queued run that names the run it repeats and how that one stood', async () => {
	mocks.user.mockReturnValue({
		id: 'user-id',
		email: 'ada@example.test',
	});
	await audit_rerun('workspace-a', 'new-run-id', {
		id: 'old-run-id',
		status: 'failed',
		model_id: 'gpt',
	});
	expect(mocks.record).toHaveBeenCalledExactlyOnceWith(
		{},
		'workspace-a',
		{ user_id: 'user-id', email: 'ada@example.test' },
		{
			action: 'run.queued',
			message: 'Started run new-run- again from old-run-.',
			entities: [
				{
					type: 'run',
					id: 'new-run-id',
					label: 'new-run-',
					role: 'primary',
				},
				{
					type: 'run',
					id: 'old-run-id',
					label: 'old-run-',
					role: 'related',
				},
			],
			data: {
				model_id: 'gpt',
				from: 'rerun',
				rerun_of: 'old-run-id',
				rerun_status: 'failed',
			},
		},
	);
});

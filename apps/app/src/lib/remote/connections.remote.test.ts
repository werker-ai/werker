import * as v from 'valibot';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { connection_schema } from '../connections/schemas.js';

const mocks = vi.hoisted(() => ({
	save: vi.fn(),
	check: vi.fn(),
	seal_key: vi.fn(),
	remove: vi.fn(),
	permission: vi.fn(),
	refresh: vi.fn(),
	audit: vi.fn(),
	form_handler: (
		_input: v.InferOutput<typeof connection_schema>,
	): Promise<{ saved: boolean }> =>
		Promise.reject(new Error('Missing form handler')),
}));

vi.mock('$app/server', () => ({
	getRequestEvent: () => ({}),
	query: <T>(handler: () => T) =>
		Object.assign(handler, { __: { type: 'query' } }),
	command: <I, O>(
		_schema: v.GenericSchema<I>,
		handler: (input: I) => Promise<O>,
	) => Object.assign(handler, { __: { type: 'command' } }),
	form: (
		_schema: typeof connection_schema,
		handler: typeof mocks.form_handler,
	) => {
		mocks.form_handler = handler;

		return { __: { type: 'form' } };
	},
}));

vi.mock('$app/env/private', () => ({
	WERKER_SEAL_PUBLIC_KEY: 'synthetic-public-key',
	WERKER_SECRET_KEY: undefined,
}));

vi.mock('#lib/server/auth/access.js', () => ({
	require_permission: mocks.permission,
}));

vi.mock('#lib/server/db.js', () => ({ db: {} }));

vi.mock('#lib/server/audit.js', () => ({
	audit: mocks.audit,
}));

vi.mock('#lib/remote/admin.remote.js', () => ({
	get_connections: () => ({ refresh: mocks.refresh }),
	get_models: () => ({ refresh: mocks.refresh }),
}));

vi.mock('#lib/remote/runs.remote.js', () => ({
	get_run_models: () => ({ refresh: mocks.refresh }),
	get_capabilities: () => ({ refresh: mocks.refresh }),
}));

vi.mock('@werkerai/core', () => ({
	save_workspace_connection: mocks.save,
	check_workspace_connection: mocks.check,
	remove_workspace_connection: mocks.remove,
	read_seal_key: mocks.seal_key,
	model_adapters: () => ['openai'],
	has_permission: () => true,
	short: (id: string) => id.slice(0, 8),
}));

import {
	delete_connection,
	test_connection,
} from './connections.remote.js';

beforeEach(() => {
	vi.clearAllMocks();
	mocks.permission.mockReturnValue({ workspace_id: 'workspace-a' });
	mocks.save.mockResolvedValue('connection');
	mocks.check.mockResolvedValue({ ok: true, message: 'Connected.' });
	mocks.remove.mockResolvedValue(undefined);
	mocks.seal_key.mockReturnValue(Buffer.alloc(32, 9));
});

const save = (input: v.InferInput<typeof connection_schema>) =>
	mocks.form_handler(v.parse(connection_schema, input));

describe('connection remote permission and credential boundary', () => {
	it('creates for the active workspace and only returns a saved flag', async () => {
		const result = await save({
			adapter: 'github',
			_key: 'synthetic-token',
			repositories: 'owner/repo',
		});

		expect(mocks.permission).toHaveBeenCalledWith(
			{},
			'create:connection',
			{ redirect_to_sign_in: false },
		);
		expect(mocks.save).toHaveBeenCalledWith(
			{},
			'workspace-a',
			{
				adapter: 'github',
				name: 'github',
				key: 'synthetic-token',
				config: { repositories: ['owner/repo'] },
			},
			Buffer.alloc(32, 9),
		);
		// What was done is recorded with the connection's name, never its key.
		expect(mocks.audit).toHaveBeenCalledWith('workspace-a', {
			action: 'connection.saved',
			message: 'Connected github.',
			entities: [
				{
					type: 'connection',
					id: 'connection',
					label: 'github',
					role: 'primary',
				},
			],
			data: { adapter: 'github', changed: false },
		});
		// The web app seals with the public key; it is given no master key.
		expect(mocks.seal_key).toHaveBeenCalledWith(
			'synthetic-public-key',
			undefined,
		);
		expect(result).toEqual({ saved: true });
		expect(JSON.stringify(result)).not.toContain('synthetic-token');
		expect(mocks.refresh).toHaveBeenCalledTimes(4);
	});

	it('requires update permission for IDs and omits unchanged credentials', async () => {
		await save({
			id: 'connection',
			adapter: 'openai',
			name: 'Writer',
			_key: '',
		});
		expect(mocks.permission).toHaveBeenCalledWith(
			{},
			'update:connection',
			{ redirect_to_sign_in: false },
		);
		expect(mocks.save.mock.calls[0]?.[2]).toEqual({
			id: 'connection',
			adapter: 'openai',
			name: 'Writer',
			config: {},
		});
	});

	it('does not save when permission is refused', async () => {
		mocks.permission.mockImplementationOnce(() => {
			throw new Error('Forbidden');
		});
		await expect(
			save({ adapter: 'openai', _key: 'synthetic-key' }),
		).rejects.toThrow('Forbidden');
		expect(mocks.save).not.toHaveBeenCalled();
	});

	it('keeps failed credential checks as form validation failures without refresh', async () => {
		mocks.save.mockRejectedValueOnce(
			new TypeError('The connection could not be verified.'),
		);
		await expect(
			save({ adapter: 'openai', _key: 'synthetic-key' }),
		).rejects.toBeDefined();
		expect(mocks.refresh).not.toHaveBeenCalled();
	});

	it('tests by workspace and ID, returns only safe check output and refreshes status', async () => {
		expect(await test_connection('connection')).toEqual({
			ok: true,
			message: 'Connected.',
		});
		expect(mocks.permission).toHaveBeenCalledWith(
			{},
			'update:connection',
			{ redirect_to_sign_in: false },
		);
		// No key of any kind: a worker opens the credential and checks.
		expect(mocks.check).toHaveBeenCalledWith(
			{},
			'workspace-a',
			'connection',
		);
		expect(mocks.seal_key).not.toHaveBeenCalled();
		expect(mocks.refresh).toHaveBeenCalledTimes(1);
	});

	it('requires delete permission and delegates active-run protection to core', async () => {
		mocks.remove.mockRejectedValueOnce(
			new TypeError('This connection is used by an active run.'),
		);
		await expect(
			delete_connection('connection'),
		).rejects.toMatchObject({
			status: 400,
			body: { message: 'This connection is used by an active run.' },
		});
		expect(mocks.permission).toHaveBeenCalledWith(
			{},
			'delete:connection',
			{ redirect_to_sign_in: false },
		);
		expect(mocks.remove).toHaveBeenCalledWith(
			{},
			'workspace-a',
			'connection',
		);
		expect(mocks.refresh).not.toHaveBeenCalled();
	});

	it('refreshes connection, capability and model lists after disconnecting', async () => {
		await delete_connection('connection');
		expect(mocks.refresh).toHaveBeenCalledTimes(4);
		expect(mocks.audit).toHaveBeenCalledWith(
			'workspace-a',
			expect.objectContaining({ action: 'connection.removed' }),
		);
	});
});

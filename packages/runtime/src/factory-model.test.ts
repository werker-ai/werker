import type { Db } from '@werkerai/db';
import * as db_api from '@werkerai/db';
import { beforeEach, expect, test, vi } from 'vitest';
import {
	factory_model_connection,
	usable_model_ids,
} from './factory-model.ts';

vi.mock('@werkerai/db', async (original) => ({
	...(await original<typeof import('@werkerai/db')>()),
	list_connection_models: vi.fn(),
	list_allowed_models: vi.fn(),
}));

vi.mock('@werkerai/connections', async (original) => ({
	...(await original<typeof import('@werkerai/connections')>()),
	adapter_chat_models: vi.fn(() => [{ id: 'model', name: 'Model' }]),
}));

// SAFETY: database functions are mocked and never access this object.
const db = {} as Db;

beforeEach(() => {
	vi.mocked(db_api.list_connection_models).mockResolvedValue([
		{
			id: 'connection',
			adapter: 'fixture',
			created_at: '',
			models_checked_at: null,
			models_check_error: null,
			model_ids: ['model'],
		},
	]);
	vi.mocked(db_api.list_allowed_models).mockResolvedValue([]);
});

test('resolves a workspace-allowed model on a connection that offers it', async () => {
	await expect(
		factory_model_connection(db, 'workspace', 'model'),
	).resolves.toBe('connection');
});

test('rejects a model excluded by the workspace', async () => {
	vi.mocked(db_api.list_allowed_models).mockResolvedValue(['other']);
	await expect(
		factory_model_connection(db, 'workspace', 'model'),
	).rejects.toThrow('not allowed');
});

test('does not switch to another connection when the queued binding is revoked', async () => {
	await expect(
		factory_model_connection(db, 'workspace', 'model', 'revoked'),
	).rejects.toThrow('No available connection');
});

test('rejects a model reported unavailable by the connection', async () => {
	vi.mocked(db_api.list_connection_models).mockResolvedValue([
		{
			id: 'connection',
			adapter: 'fixture',
			created_at: '',
			models_checked_at: null,
			models_check_error: null,
			model_ids: ['other'],
		},
	]);
	await expect(
		factory_model_connection(db, 'workspace', 'model'),
	).rejects.toThrow('No available connection');
});

test('the usable models are offered, not known unavailable, and allowed', async () => {
	vi.mocked(db_api.list_connection_models).mockResolvedValue([
		{
			id: 'checked',
			adapter: 'fixture',
			created_at: '',
			models_checked_at: null,
			models_check_error: null,
			model_ids: ['other'],
		},
		{
			id: 'unchecked',
			adapter: 'fixture',
			created_at: '',
			models_checked_at: null,
			models_check_error: null,
			model_ids: [],
		},
	]);
	expect(await usable_model_ids(db, 'workspace')).toEqual(['model']);

	vi.mocked(db_api.list_allowed_models).mockResolvedValue(['other']);
	expect(await usable_model_ids(db, 'workspace')).toEqual([]);
});

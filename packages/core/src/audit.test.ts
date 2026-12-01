import * as db_api from '@werkerai/db';
import { beforeEach, expect, test, vi } from 'vitest';
import {
	record_script_run,
	record_system_action,
	rerun_action,
} from './audit.ts';
import type { Database } from './database.ts';

vi.mock('@werkerai/db', async (original) => ({
	...(await original<typeof import('@werkerai/db')>()),
	record_audit_event: vi.fn(),
}));

// SAFETY: @werkerai/db is mocked, so db is only handed on, never used.
const db = {} as Database;

beforeEach(() => {
	vi.clearAllMocks();
});

test('a run a script started is recorded from Werker, naming the script', async () => {
	await record_script_run(
		db,
		'workspace',
		'enqueue',
		'run.queued',
		'0123456789abcdef',
		{ model_id: 'model' },
	);
	expect(db_api.record_audit_event).toHaveBeenCalledWith(
		db,
		'workspace',
		{
			action: 'run.queued',
			source: 'system',
			message: 'Started run 01234567 from enqueue.',
			entities: [
				{
					type: 'run',
					id: '0123456789abcdef',
					label: '01234567',
					role: 'primary',
				},
			],
			data: { model_id: 'model', script: 'enqueue' },
		},
	);
});

test('an operator action is recorded from Werker', async () => {
	await record_system_action(db, 'workspace', {
		action: 'member.added',
		message: 'Added ada@example.test as owner.',
		entities: [],
	});
	expect(db_api.record_audit_event).toHaveBeenCalledWith(
		db,
		'workspace',
		expect.objectContaining({
			action: 'member.added',
			source: 'system',
		}),
	);
});

test('a rerun is a queued run that names the run it repeats and how that one stood', () => {
	expect(
		rerun_action('new-run-id', {
			id: 'old-run-id',
			status: 'failed',
			model_id: 'gpt',
		}),
	).toEqual({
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
	});
});

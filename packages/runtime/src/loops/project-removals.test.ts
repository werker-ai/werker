import * as db_api from '@werkerai/db';
import { beforeEach, expect, test, vi } from 'vitest';
import { remove_due_projects } from './project-removals.ts';

vi.mock('@werkerai/db', async (original) => ({
	...(await original<typeof import('@werkerai/db')>()),
	list_project_removals: vi.fn(),
	finish_project_removal: vi.fn(),
}));

// SAFETY: @werkerai/db is mocked, so db is only handed on, never used.
const db = {} as db_api.Db;

const first = { workspace_id: 'w1', project_id: 'p1' };
const second = { workspace_id: 'w1', project_id: 'p2' };

beforeEach(() => {
	vi.resetAllMocks();
	vi.spyOn(console, 'error').mockImplementation(() => {});
});

test('removes each folder, then forgets its removal, oldest first', async () => {
	vi.mocked(db_api.list_project_removals).mockResolvedValue([
		first,
		second,
	]);

	const remove = vi.fn().mockResolvedValue(undefined);

	await remove_due_projects(db, '/projects', remove);

	expect(remove.mock.calls).toEqual([
		[{ dir: '/projects', ...first }],
		[{ dir: '/projects', ...second }],
	]);
	expect(vi.mocked(db_api.finish_project_removal).mock.calls).toEqual(
		[
			[db, first],
			[db, second],
		],
	);
});

test('a folder that cannot be removed keeps its removal and the rest go on', async () => {
	vi.mocked(db_api.list_project_removals).mockResolvedValue([
		first,
		second,
	]);

	const remove = vi
		.fn()
		.mockRejectedValueOnce(new Error('busy'))
		.mockResolvedValue(undefined);

	await remove_due_projects(db, '/projects', remove);

	expect(vi.mocked(db_api.finish_project_removal).mock.calls).toEqual(
		[[db, second]],
	);
});

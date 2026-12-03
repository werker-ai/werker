import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import {
	mkdirSync,
	mkdtempSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import {
	advance_project,
	changed_project_files,
	list_project_files,
	merge_project_versions,
	pack_project,
	read_project_file,
	remove_project,
	save_project_version,
	type ProjectLocation,
} from './store.ts';

let root: string;
let location: ProjectLocation;

beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), 'werker-store-'));
	location = {
		dir: join(root, 'projects'),
		workspace_id: randomUUID(),
		project_id: randomUUID(),
	};
});

afterEach(() => rmSync(root, { recursive: true, force: true }));

/** A folder with these files, packed as a sandbox packs /work. */
function packed(files: Record<string, string>) {
	const folder = mkdtempSync(join(root, 'work-'));

	for (const [path, content] of Object.entries(files)) {
		mkdirSync(join(folder, path, '..'), { recursive: true });
		writeFileSync(join(folder, path), content);
	}

	return execFileSync('tar', ['-czf', '-', '-C', folder, '.'], {
		maxBuffer: 64 * 1024 * 1024,
	});
}

const save = (
	archive: Buffer,
	parent: string | null = null,
	message = 'a step',
) =>
	save_project_version(location, {
		run_id: randomUUID(),
		parent,
		archive,
		message,
	});

test('a packed folder becomes a version that can be listed and read', async () => {
	const first = await save(
		packed({ 'src/index.js': 'one', 'README.md': '# Hi' }),
	);

	expect(first.changed).toBe(true);
	expect(first.file_count).toBe(2);
	expect(first.size).toBe(7);
	expect(await list_project_files(location, first.commit_id)).toEqual(
		[
			{ path: 'README.md', size: 4 },
			{ path: 'src/index.js', size: 3 },
		],
	);
	expect(
		(
			await read_project_file(
				location,
				first.commit_id,
				'src/index.js',
				100,
			)
		)?.toString(),
	).toBe('one');
});

test('the next version drops a deleted file and keeps history', async () => {
	const first = await save(packed({ 'a.txt': 'a', 'b.txt': 'b' }));

	const second = await save(
		packed({ 'a.txt': 'a2' }),
		first.commit_id,
	);

	expect(
		(await list_project_files(location, second.commit_id)).map(
			(file) => file.path,
		),
	).toEqual(['a.txt']);
	expect(
		(
			await read_project_file(location, first.commit_id, 'b.txt', 10)
		)?.toString(),
	).toBe('b');
});

test('the same files again are not a new version', async () => {
	const first = await save(packed({ 'a.txt': 'a' }));
	const again = await save(packed({ 'a.txt': 'a' }), first.commit_id);

	expect(again).toMatchObject({
		changed: false,
		commit_id: first.commit_id,
	});
});

test('two runs that changed different files are joined', async () => {
	const base = await save(packed({ 'a.txt': 'a', 'b.txt': 'b' }));

	const one = await save(
		packed({ 'a.txt': 'a1', 'b.txt': 'b' }),
		base.commit_id,
	);

	const two = await save(
		packed({ 'a.txt': 'a', 'b.txt': 'b2' }),
		base.commit_id,
	);

	const merged = await merge_project_versions(location, {
		newest: one.commit_id,
		saved: two.commit_id,
		message: 'joined',
	});

	const read = async (path: string) =>
		(
			await read_project_file(location, merged!.commit_id, path, 10)
		)?.toString();

	expect(await read('a.txt')).toBe('a1');
	expect(await read('b.txt')).toBe('b2');
});

test('two runs that changed the same file are not joined', async () => {
	const base = await save(packed({ 'a.txt': 'a' }));
	const one = await save(packed({ 'a.txt': 'one' }), base.commit_id);
	const two = await save(packed({ 'a.txt': 'two' }), base.commit_id);

	expect(
		await merge_project_versions(location, {
			newest: one.commit_id,
			saved: two.commit_id,
			message: 'joined',
		}),
	).toBeNull();
});

test('what the project ignores is left out', async () => {
	const saved = await save(
		packed({
			'.gitignore': 'dist/\n',
			'dist/app.js': 'built',
			'app.js': 'source',
		}),
	);

	expect(
		(await list_project_files(location, saved.commit_id)).map(
			(file) => file.path,
		),
	).toEqual(['.gitignore', 'app.js']);
});

test('a version packs as a zip and as a tar a sandbox can unpack', async () => {
	const saved = await save(packed({ 'docs/a.md': 'text' }));

	await advance_project(location, saved.commit_id);

	const zip = await pack_project(location, saved.commit_id, 'zip');

	expect(zip.subarray(0, 2).toString()).toBe('PK');

	const tar = await pack_project(location, saved.commit_id, 'tar.gz');

	expect(
		execFileSync('tar', ['-tzf', '-'], { input: tar }).toString(),
	).toContain('docs/a.md');
});

test('a file that is missing or too large is not read', async () => {
	const saved = await save(packed({ 'a.txt': 'four' }));

	expect(
		await read_project_file(location, saved.commit_id, 'no.txt', 10),
	).toBeNull();
	expect(
		await read_project_file(location, saved.commit_id, 'a.txt', 3),
	).toBeNull();
});

test('a link out of the folder is saved as a link, not followed', async () => {
	const folder = mkdtempSync(join(root, 'work-'));

	writeFileSync(join(root, 'secret'), 'outside');
	symlinkSync(join(root, 'secret'), join(folder, 'link'));

	const saved = await save(
		execFileSync('tar', ['-czf', '-', '-C', folder, '.']),
	);

	const content = await read_project_file(
		location,
		saved.commit_id,
		'link',
		1000,
	);

	expect(content?.toString()).toBe(join(root, 'secret'));
});

test('names that are not IDs or versions are refused', async () => {
	await expect(
		save_project_version(
			{ ...location, project_id: '../../etc' },
			{
				run_id: randomUUID(),
				parent: null,
				archive: Buffer.alloc(0),
				message: '',
			},
		),
	).rejects.toThrow('Not a project');
	await expect(
		list_project_files(location, 'main; rm -rf /'),
	).rejects.toThrow('Not a project version');
});

test('a version lists the files it added, changed and removed', async () => {
	const first = await save(packed({ 'a.txt': 'a', 'b.txt': 'b' }));

	const second = await save(
		packed({ 'a.txt': 'a2', 'c.txt': 'c' }),
		first.commit_id,
	);

	expect(
		await changed_project_files(location, first.commit_id),
	).toEqual([
		{ path: 'a.txt', change: 'added' },
		{ path: 'b.txt', change: 'added' },
	]);
	expect(
		await changed_project_files(location, second.commit_id),
	).toEqual([
		{ path: 'a.txt', change: 'modified' },
		{ path: 'b.txt', change: 'deleted' },
		{ path: 'c.txt', change: 'added' },
	]);
});

test('a removed project has no repository left, and removing twice is fine', async () => {
	const saved = await save(packed({ 'a.txt': 'a' }));

	await remove_project(location);
	await expect(
		list_project_files(location, saved.commit_id),
	).rejects.toThrow();
	await remove_project(location);
	await expect(
		remove_project({ ...location, project_id: '../x' }),
	).rejects.toThrow('Not a project');
});

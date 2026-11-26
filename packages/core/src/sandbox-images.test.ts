import * as db_api from '@werkerai/db';
import type { SandboxImage } from '@werkerai/domain';
import { beforeEach, expect, test, vi } from 'vitest';
import {
	add_sandbox_image,
	probe_sandbox_image,
	remove_sandbox_image,
	set_default_sandbox_image,
} from './sandbox-images.ts';

vi.mock('@werkerai/db', () => ({
	add_sandbox_image: vi.fn(async () => {}),
	remove_sandbox_image: vi.fn(async () => true),
	update_instance_settings: vi.fn(async () => {}),
	list_sandbox_images: vi.fn(),
}));

const listed = (image: string, is_default = false): SandboxImage => ({
	image,
	is_default,
	contents: null,
	probed_at: null,
	probe_error: null,
	probing: false,
});

// SAFETY: the functions under test only hand the database on to the
// mocked queries above, which never use it.
const db = {} as db_api.Db;

beforeEach(() => {
	vi.clearAllMocks();
	vi.mocked(db_api.list_sandbox_images).mockResolvedValue([
		listed('node:22-alpine', true),
		listed('python:3.13-slim'),
	]);
});

test('an image is listed trimmed, and a reference that is not one is refused', async () => {
	await add_sandbox_image(db, ' python:3.13-slim ');
	expect(db_api.add_sandbox_image).toHaveBeenCalledExactlyOnceWith(
		db,
		'python:3.13-slim',
	);

	await expect(add_sandbox_image(db, 'node 22')).rejects.toThrow(
		TypeError,
	);
	await expect(add_sandbox_image(db, '')).rejects.toThrow(
		'An image is required.',
	);
	expect(db_api.add_sandbox_image).toHaveBeenCalledOnce();
});

test('only a listed image is probed again, removed or made the default', async () => {
	for (const change of [
		probe_sandbox_image,
		remove_sandbox_image,
		set_default_sandbox_image,
	])
		await expect(change(db, 'ubuntu:24.04')).rejects.toThrow(
			'ubuntu:24.04 is not listed.',
		);

	expect(db_api.add_sandbox_image).not.toHaveBeenCalled();
	expect(db_api.remove_sandbox_image).not.toHaveBeenCalled();
	expect(db_api.update_instance_settings).not.toHaveBeenCalled();
});

test('the default image is not removed; another one is', async () => {
	await expect(
		remove_sandbox_image(db, 'node:22-alpine'),
	).rejects.toThrow('The default image cannot be removed.');
	expect(db_api.remove_sandbox_image).not.toHaveBeenCalled();

	await remove_sandbox_image(db, 'python:3.13-slim');
	expect(db_api.remove_sandbox_image).toHaveBeenCalledExactlyOnceWith(
		db,
		'python:3.13-slim',
	);
});

test('making a listed image the default changes only that setting', async () => {
	await set_default_sandbox_image(db, 'python:3.13-slim');
	expect(
		db_api.update_instance_settings,
	).toHaveBeenCalledExactlyOnceWith(db, {
		sandbox_image: 'python:3.13-slim',
	});
});

test('probing again asks for a new probe of the listed image', async () => {
	await probe_sandbox_image(db, 'python:3.13-slim');
	expect(db_api.add_sandbox_image).toHaveBeenCalledExactlyOnceWith(
		db,
		'python:3.13-slim',
	);
});

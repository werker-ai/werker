import { expect } from 'vitest';
import type { Db } from './client/client.ts';
import {
	read_instance_settings,
	update_instance_settings,
} from './workspace/instance-settings.ts';
import {
	add_sandbox_image,
	claim_sandbox_image_probe,
	list_sandbox_images,
	record_sandbox_image_probe,
	remove_sandbox_image,
	sandbox_image_probe_running,
} from './sandbox-images.ts';
import { pg_test, test_database } from './testing.ts';

/** Runs `work` against a new database, then drops it. */
async function with_database(work: (db: Db) => Promise<void>) {
	const { db, drop } = await test_database();

	try {
		await work(db);
	} finally {
		await drop();
	}
}

const docker = 'docker-gvisor ssh://deploy@box';

pg_test(
	'the default image is always listed, and cannot be removed',
	() =>
		with_database(async (db) => {
			expect(await list_sandbox_images(db)).toMatchObject([
				{ image: 'node:22-alpine', is_default: true, contents: null },
			]);

			await add_sandbox_image(db, 'python:3.13-slim');
			// Making an unlisted image the default lists it.
			await update_instance_settings(db, {
				sandbox_image: ' node:24-alpine ',
			});

			expect(
				(await list_sandbox_images(db)).map((image) => [
					image.image,
					image.is_default,
				]),
			).toEqual([
				['node:24-alpine', true],
				['node:22-alpine', false],
				['python:3.13-slim', false],
			]);
			expect((await read_instance_settings(db)).sandbox_image).toBe(
				'node:24-alpine',
			);

			await expect(
				remove_sandbox_image(db, 'node:24-alpine'),
			).rejects.toThrow('The default image cannot be removed.');
			expect(await remove_sandbox_image(db, 'node:22-alpine')).toBe(
				true,
			);
			expect(await remove_sandbox_image(db, 'node:22-alpine')).toBe(
				false,
			);
		}),
	30_000,
);

pg_test(
	'an image is probed once where sandboxes run, and again when asked or when they run elsewhere',
	() =>
		with_database(async (db) => {
			// Without a sandbox host nothing is due.
			expect((await list_sandbox_images(db))[0]?.probing).toBe(false);

			await update_instance_settings(db, {
				sandbox_host: 'ssh://deploy@box',
			});
			expect((await list_sandbox_images(db))[0]?.probing).toBe(true);

			// One worker takes it; a second finds nothing to take.
			expect(await claim_sandbox_image_probe(db, docker)).toBe(
				'node:22-alpine',
			);
			expect(await claim_sandbox_image_probe(db, docker)).toBeNull();
			expect(await sandbox_image_probe_running(db)).toBe(true);

			await record_sandbox_image_probe(db, {
				image: 'node:22-alpine',
				probed_on: docker,
				contents: 'Languages: node 22.1.',
				error: null,
			});
			expect(await sandbox_image_probe_running(db)).toBe(false);
			expect((await list_sandbox_images(db))[0]).toMatchObject({
				contents: 'Languages: node 22.1.',
				probe_error: null,
				probing: false,
			});
			expect(await claim_sandbox_image_probe(db, docker)).toBeNull();

			// Asked for again: due, and a failure keeps what was found.
			await add_sandbox_image(db, 'node:22-alpine');
			expect(await claim_sandbox_image_probe(db, docker)).toBe(
				'node:22-alpine',
			);
			await record_sandbox_image_probe(db, {
				image: 'node:22-alpine',
				probed_on: docker,
				contents: null,
				error: 'pull failed',
			});
			expect((await list_sandbox_images(db))[0]).toMatchObject({
				contents: 'Languages: node 22.1.',
				probe_error: 'pull failed',
				probing: false,
			});

			// A new provider key: a failure may have been for want of one.
			await update_instance_settings(db, { sandbox_key: 'sealed' });
			expect((await list_sandbox_images(db))[0]?.probing).toBe(true);
			expect(await claim_sandbox_image_probe(db, docker)).toBe(
				'node:22-alpine',
			);
			await record_sandbox_image_probe(db, {
				image: 'node:22-alpine',
				probed_on: docker,
				contents: 'Languages: node 22.1.',
				error: null,
			});

			// Asked for while a probe is running: still due afterwards,
			// as that probe may have used the key from before.
			await add_sandbox_image(db, 'node:22-alpine');
			expect(await claim_sandbox_image_probe(db, docker)).toBe(
				'node:22-alpine',
			);
			await new Promise((done) => setTimeout(done, 20));
			await update_instance_settings(db, { sandbox_key: 'newer' });
			await record_sandbox_image_probe(db, {
				image: 'node:22-alpine',
				probed_on: docker,
				contents: null,
				error: 'needs a key',
			});
			expect((await list_sandbox_images(db))[0]?.probing).toBe(true);
			expect(await claim_sandbox_image_probe(db, docker)).toBe(
				'node:22-alpine',
			);
			await record_sandbox_image_probe(db, {
				image: 'node:22-alpine',
				probed_on: docker,
				contents: 'Languages: node 22.1.',
				error: null,
			});
			expect((await list_sandbox_images(db))[0]).toMatchObject({
				probe_error: null,
				probing: false,
			});

			// Another provider: what was found here is not known there.
			await update_instance_settings(db, {
				sandbox_adapter: 'daytona',
				sandbox_host: 'https://app.daytona.io/api',
			});
			expect((await list_sandbox_images(db))[0]).toMatchObject({
				contents: null,
				probe_error: null,
				probing: true,
			});
			expect(
				await claim_sandbox_image_probe(
					db,
					'daytona https://app.daytona.io/api',
				),
			).toBe('node:22-alpine');
		}),
	30_000,
);

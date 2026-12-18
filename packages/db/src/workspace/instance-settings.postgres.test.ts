import { expect } from 'vitest';
import {
	read_instance_settings,
	read_sandbox_key,
	update_instance_settings,
} from './instance-settings.ts';
import { pg_test, test_database } from '../testing.ts';

pg_test(
	'each sandbox provider keeps its own key, and only the chosen one’s is used',
	async () => {
		const { db, drop } = await test_database();

		try {
			await update_instance_settings(db, {
				sandbox_adapter: 'daytona',
				sandbox_host: 'https://app.daytona.io/api',
			});
			await update_instance_settings(db, {
				sandbox_key: 'sealed-key',
			});

			// Saving the same provider again, or anything else, keeps it.
			await update_instance_settings(db, {
				sandbox_adapter: 'daytona',
				sandbox_image: 'node:24-alpine',
			});
			expect(await read_sandbox_key(db)).toBe('sealed-key');

			// Another provider must never be sent this one's key.
			await update_instance_settings(db, {
				sandbox_adapter: 'docker-cloud',
				sandbox_host: 'https://connect.docker.com/sandboxes',
			});
			expect(await read_sandbox_key(db)).toBeNull();
			expect(await read_instance_settings(db)).toMatchObject({
				sandbox_adapter: 'docker-cloud',
				sandbox_host: 'https://connect.docker.com/sandboxes',
				sandbox_key_set: false,
			});

			// It gets a key of its own.
			await update_instance_settings(db, {
				sandbox_key: 'docker-key',
			});
			expect(await read_sandbox_key(db)).toBe('docker-key');

			await update_instance_settings(db, {
				sandbox_adapter: 'e2b',
			});
			expect(await read_sandbox_key(db)).toBeNull();
			await update_instance_settings(db, { sandbox_key: 'e2b-key' });
			expect(await read_sandbox_key(db)).toBe('e2b-key');

			// Switching back uses the key saved for that provider.
			await update_instance_settings(db, {
				sandbox_adapter: 'daytona',
				sandbox_host: 'https://app.daytona.io/api',
			});
			expect(await read_sandbox_key(db)).toBe('sealed-key');
			expect((await read_instance_settings(db)).sandbox_key_set).toBe(
				true,
			);

			// A key saved with the change of provider is the new one's.
			await update_instance_settings(db, {
				sandbox_adapter: 'daytona',
				sandbox_key: 'daytona-key',
			});
			expect(await read_sandbox_key(db)).toBe('daytona-key');

			// Removing a key removes only the chosen provider's.
			await update_instance_settings(db, { sandbox_key: null });
			expect(await read_sandbox_key(db)).toBeNull();
			await update_instance_settings(db, {
				sandbox_adapter: 'docker-cloud',
				sandbox_host: 'https://connect.docker.com/sandboxes',
			});
			expect(await read_sandbox_key(db)).toBe('docker-key');

			// The app role cannot read the keys of the other providers.
			await expect(
				db.query('SELECT * FROM sandbox_provider_keys'),
			).rejects.toThrow(/permission denied/);

			await expect(
				update_instance_settings(db, {
					// @ts-expect-error not a sandbox adapter
					sandbox_adapter: 'elsewhere',
				}),
			).rejects.toThrow(/check constraint/);
		} finally {
			await drop();
		}
	},
	30_000,
);

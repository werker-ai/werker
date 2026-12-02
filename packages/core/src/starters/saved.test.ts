import {
	create_factory,
	delete_factory_starter,
	rename_factory_starter,
	save_factory_as_starter,
	update_starter_from_factory,
} from '@werkerai/core';
import type { Db } from '@werkerai/db';
import { expect, test } from 'vitest';

// SAFETY: these validation paths return before accessing the database.
const db = {} as Db;
const id = '00000000-0000-4000-8000-000000000001';

test('a malformed starter is refused before database access', async () => {
	await expect(
		create_factory(db, 'workspace', {
			name: 'Team',
			description: '',
			starter_id: 'not-an-id',
		}),
	).rejects.toThrow('No such starter');
	await expect(
		delete_factory_starter(db, 'workspace', 'bad'),
	).resolves.toBeUndefined();
	await expect(
		rename_factory_starter(db, 'workspace', 'bad', {
			name: 'Starter',
			description: '',
		}),
	).resolves.toBe(false);
});

test('a starter needs a name', async () => {
	await expect(
		rename_factory_starter(db, 'workspace', id, {
			name: '  ',
			description: '',
		}),
	).rejects.toThrow('A starter needs a name.');
});

test('saving or updating from a malformed factory does nothing', async () => {
	await expect(
		save_factory_as_starter(db, 'workspace', 'bad'),
	).resolves.toBeUndefined();
	await expect(
		update_starter_from_factory(db, 'workspace', 'bad'),
	).resolves.toBeUndefined();
});

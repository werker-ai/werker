import {
	get_team_setup,
	read_team_setup,
	set_up_team,
} from '@werkerai/core';
import type { Db } from '@werkerai/db';
import { expect, test } from 'vitest';

// SAFETY: these paths return before accessing the database.
const db = {} as Db;

test('something that is not a factory ID has no team to set up or follow', async () => {
	expect(
		await set_up_team(db, 'tenant', 'not-an-id'),
	).toBeUndefined();
	expect(await get_team_setup(db, 'tenant', 'not-an-id')).toBeNull();
	expect(await read_team_setup(db, 'tenant', 'not-an-id')).toEqual({
		setup: null,
		events: [],
	});
});

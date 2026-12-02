import { audit, instance_entity } from '#lib/server/audit.js';
import { checked, instance_admin } from '#lib/server/auth/guards.js';
import { db } from '#lib/server/db.js';
import { command, query } from '$app/server';
import {
	get_retention_settings,
	update_retention_settings,
} from '@werkerai/core';
import { valid_retention_days } from '@werkerai/rules';
import * as v from 'valibot';

/** Whole days within the limit, or null to keep for ever. */
const days = v.pipe(
	v.nullable(v.number()),
	v.check((value) => valid_retention_days(value)),
);

/** How long the instance keeps what grows with use. Instance admins only. */
export const get_retention = query(() => {
	instance_admin();

	return get_retention_settings(db);
});

/** Saves how long the instance keeps what grows with use. */
export const save_retention = command(
	v.object({
		keep_run_detail_days: days,
		keep_audit_days: days,
		keep_ended_items_days: days,
	}),
	async (change) => {
		instance_admin();
		await checked(() => update_retention_settings(db, change));
		await audit(null, {
			action: 'instance.retention_changed',
			message: 'Changed how long the instance keeps its records.',
			entities: [instance_entity],
			data: change,
		});
		void get_retention().refresh();
	},
);

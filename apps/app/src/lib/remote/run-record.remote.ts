import { db } from '#lib/server/db.js';
import { found, membership_for } from '#lib/server/auth/guards.js';
import { query } from '$app/server';
import {
	get_run_batch as core_get_run_batch,
	get_run_interventions as core_get_run_interventions,
	get_run_usage as core_get_run_usage,
} from '@werkerai/core';
import * as v from 'valibot';

/**
 * Times a person stepped in on a run: questions answered, stops, and
 * runs of it again after it failed, from the audit log.
 */
export const get_run_interventions = query(v.string(), async (id) => {
	const membership = membership_for('view:run');

	return found(
		await core_get_run_interventions(db, membership.workspace_id, id),
	);
});

/** The jobs a run queued, one per item; empty when it queued none. */
export const get_run_batch = query(v.string(), async (id) => {
	const membership = membership_for('view:run');

	return core_get_run_batch(db, membership.workspace_id, id);
});

/** What a run spent, per model; empty when nothing was recorded. */
export const get_run_usage = query(v.string(), (id) => {
	const membership = membership_for('view:run');

	return core_get_run_usage(db, membership.workspace_id, id);
});

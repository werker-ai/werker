import { require_permission } from '#lib/server/access.js';
import { db } from '#lib/server/db.js';
import { getRequestEvent, query } from '$app/server';
import { error } from '@sveltejs/kit';
import { get_run as core_get_run, list_runs } from '@werkerai/core';
import * as v from 'valibot';

/** The active tenant's latest runs (up to 50). */
export const get_runs = query(async () => {
	const membership = require_permission(
		getRequestEvent(),
		'view:run',
		{
			redirect_to_sign_in: false,
		},
	);
	return {
		tenant_name: membership.tenant_name,
		runs: await list_runs(db, membership.tenant_id),
	};
});

/** One run in the active tenant; 404 when it is not there. */
export const get_run = query(v.string(), async (id) => {
	const membership = require_permission(
		getRequestEvent(),
		'view:run',
		{
			redirect_to_sign_in: false,
		},
	);
	const run = await core_get_run(db, membership.tenant_id, id);
	if (!run) error(404, 'Not found');
	return run;
});

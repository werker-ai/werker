import { db } from '#lib/server/db.js';
import { load_run_page } from '#lib/server/run-page.js';
import { redirect } from '@sveltejs/kit';
import { get_run_factory } from '@werkerai/core';
import type { PageServerLoad } from './$types';

/**
 * This page follows a request while it becomes saved work. Once the
 * work is saved the run has its own page.
 */
export const load: PageServerLoad = async (event) => {
	const { run, workspace_id } = await load_run_page(
		event,
		event.params.id,
	);

	if (!run.is_generating) redirect(307, `/runs/${run.id}`);

	// Creation made a team: its factory's page is where the work is.
	const factory = await get_run_factory(db, workspace_id, run.id);

	if (factory) redirect(307, `/factories/${factory.id}`);

	return { run };
};

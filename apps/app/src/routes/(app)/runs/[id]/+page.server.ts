import { load_run_page } from '#lib/server/run-page.js';
import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';

/**
 * A described run whose work is not saved yet has nothing to show
 * here: its creation page follows it, also when it failed or was
 * stopped before anything was saved.
 */
export const load: PageServerLoad = async (event) => {
	const { run } = await load_run_page(event, event.params.id);

	if (run.is_generating) redirect(307, `/new/${run.id}`);

	return { run };
};

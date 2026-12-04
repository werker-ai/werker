import {
	save_member_run_preferences,
	type Auth,
} from '@werkerai/auth';
import type { RunPreferences } from '@werkerai/domain';
import { list_run_models } from '../connections/connections.ts';
import type { Database } from '../database.ts';

/** Only a model this workspace can use may be saved as a personal default. */
export async function set_run_preferences(
	auth: Auth,
	db: Database,
	workspace_id: string,
	user_id: string,
	preferences: RunPreferences,
) {
	const models = await list_run_models(db, workspace_id);

	const ids = [
		preferences.new_run_model,
		preferences.new_planning_model === 'run'
			? null
			: preferences.new_planning_model,
	];

	if (
		ids.some(
			(id) => id !== null && !models.some((model) => model.id === id),
		)
	)
		throw new TypeError(
			'Choose a model available in this workspace.',
		);
	await save_member_run_preferences(
		auth,
		user_id,
		workspace_id,
		preferences,
	);
}

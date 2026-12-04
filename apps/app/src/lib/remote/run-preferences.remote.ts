import { checked, membership_for } from '#lib/server/auth/guards.js';
import { auth, db } from '#lib/server/db.js';
import { command, getRequestEvent } from '$app/server';
import { set_run_preferences } from '@werkerai/core';
import * as v from 'valibot';

export const save_run_preferences = command(
	v.object({
		new_run_model: v.nullable(v.string()),
		new_planning_model: v.nullable(v.string()),
		hide_dictation: v.boolean(),
	}),
	async (preferences) => {
		const membership = membership_for('run:workflow');
		const user_id = getRequestEvent().locals.user!.id;
		await checked(() =>
			set_run_preferences(
				auth(),
				db,
				membership.workspace_id,
				user_id,
				preferences,
			),
		);
	},
);

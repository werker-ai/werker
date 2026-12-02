import { audit } from '#lib/server/audit.js';
import { db } from '#lib/server/db.js';
import { checked, membership_for } from '#lib/server/auth/guards.js';
import { command, query } from '$app/server';
import {
	get_dictation_model as core_get_dictation_model,
	set_dictation_model as core_set_dictation_model,
	start_dictation as core_start_dictation,
	list_dictation_models,
} from '@werkerai/core';
import * as v from 'valibot';

/** Whether people in this workspace can dictate what they describe. */
export const get_dictation_ready = query(async () => {
	const membership = membership_for('run:workflow');

	return !!(await core_get_dictation_model(
		db,
		membership.workspace_id,
	));
});

/**
 * What the browser needs to dictate once: a credential for the
 * provider's live transcription that works for a minute. The audio
 * goes from the browser straight to the provider.
 */
export const start_dictation = command(() => {
	const membership = membership_for('run:workflow');

	return checked(() =>
		core_start_dictation(db, membership.workspace_id),
	);
});

/**
 * The dictation models the workspace's connections can serve, and the
 * one chosen; null while dictation is off.
 */
export const get_dictation_setting = query(async () => {
	const membership = membership_for('view:connection');

	const [models, chosen] = await Promise.all([
		list_dictation_models(db, membership.workspace_id),
		core_get_dictation_model(db, membership.workspace_id),
	]);

	return { models, chosen };
});

/** Sets the dictation model; null turns dictation off. */
export const set_dictation_model = command(
	v.nullable(v.string()),
	async (model_id) => {
		const membership = membership_for('update:connection');

		const chosen = await checked(() =>
			core_set_dictation_model(db, membership.workspace_id, model_id),
		);

		await audit(membership.workspace_id, {
			action: 'models.dictation_changed',
			message: chosen
				? `Set the dictation model to ${chosen}.`
				: 'Turned dictation off.',
			entities: [],
			data: { model: chosen },
		});
		void get_dictation_setting().refresh();
		void get_dictation_ready().refresh();
	},
);

import { get_factory_presets } from '#lib/factories.remote.js';
import { audit, short } from '#lib/server/audit.js';
import { author } from '#lib/server/author.js';
import { db } from '#lib/server/db.js';
import {
	checked,
	found,
	membership_for,
} from '#lib/server/guards.js';
import { command, query } from '$app/server';
import {
	apply_preset_change as core_apply_preset_change,
	ask_preset_change as core_ask_preset_change,
	discard_preset_change as core_discard_preset_change,
	list_tenant_models,
	read_preset_change,
} from '@werkerai/core';
import * as v from 'valibot';

/**
 * Changing the role presets by asking: the same run, diff and
 * Apply or Discard as a starter's (docs/ui.md "Role presets").
 */

const id = v.pipe(v.string(), v.minLength(1));

/** The latest change to the presets by asking, with what its run said. */
export const get_preset_change = query(() => {
	const { tenant_id } = membership_for('view:agent');

	return read_preset_change(db, tenant_id, () =>
		list_tenant_models(db, tenant_id),
	);
});

/** Asks for a change to the presets in words; nothing is saved yet. */
export const ask_preset_change = command(
	v.object({ request: v.string() }),
	async ({ request }) => {
		const { tenant_id } = membership_for('update:agent');

		const asked = await checked(() =>
			core_ask_preset_change(
				db,
				tenant_id,
				request,
				() => list_tenant_models(db, tenant_id),
				author(),
			),
		);

		await audit(tenant_id, {
			action: asked.run_id
				? 'factory.starter_change_queued'
				: 'factory.starter_change_failed',
			message: asked.run_id
				? 'Asked for a change to the role presets.'
				: 'Could not start a change to the role presets.',
			entities: asked.run_id
				? [
						{
							type: 'run',
							id: asked.run_id,
							label: short(asked.run_id),
							role: 'related',
						},
					]
				: [],
			data: { target: 'presets', change_id: asked.change_id },
		});
		await get_preset_change().refresh();

		return asked;
	},
);

/** Writes a waiting proposal to the presets it changes. */
export const apply_preset_change = command(id, async (change_id) => {
	const { tenant_id } = membership_for('update:agent');

	const applied = found(
		await checked(() =>
			core_apply_preset_change(
				db,
				tenant_id,
				change_id,
				() => list_tenant_models(db, tenant_id),
				author(),
			),
		),
	);

	await audit(tenant_id, {
		action: 'factory.starter_changed',
		message: 'Applied a proposed change to the role presets.',
		entities: [],
		data: {
			target: 'presets',
			change_id,
			roles: applied.roles.join(', '),
		},
	});
	await Promise.all([
		get_preset_change().refresh(),
		get_factory_presets().refresh(),
	]);

	return applied;
});

/** Discards a waiting proposal; the presets stay as they are. */
export const discard_preset_change = command(
	id,
	async (change_id) => {
		const { tenant_id } = membership_for('update:agent');

		found(await core_discard_preset_change(db, tenant_id, change_id));

		await audit(tenant_id, {
			action: 'factory.starter_change_discarded',
			message: 'Discarded a proposed change to the role presets.',
			entities: [],
			data: { target: 'presets', change_id },
		});
		await get_preset_change().refresh();
	},
);

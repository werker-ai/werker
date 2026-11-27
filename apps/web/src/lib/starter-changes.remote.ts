import {
	get_factory_starters,
	get_starter_overview,
	get_starter_overviews,
} from '#lib/factory-starters.remote.js';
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
	apply_starter_change as core_apply_starter_change,
	ask_starter_change as core_ask_starter_change,
	discard_starter_change as core_discard_starter_change,
	list_tenant_models,
	read_starter_change,
} from '@werkerai/core';
import * as v from 'valibot';

const id = v.pipe(v.string(), v.minLength(1));

const run_entity = (run_id: string) =>
	({
		type: 'run',
		id: run_id,
		label: short(run_id),
		role: 'related',
	}) as const;

/** A starter's latest change by asking, with what its run has said. */
export const get_starter_change = query(id, (starter_id) => {
	const membership = membership_for('view:agent');

	return read_starter_change(db, membership.tenant_id, starter_id);
});

/**
 * Asks for a change to a starter in words: a run proposes the
 * starter's team after it, shown as a diff before anything is saved.
 */
export const ask_starter_change = command(
	v.object({ starter_id: id, request: v.string() }),
	async ({ starter_id, request }) => {
		const membership = membership_for('update:agent');
		const { tenant_id } = membership;

		const asked = found(
			await checked(() =>
				core_ask_starter_change(
					db,
					tenant_id,
					starter_id,
					request,
					() => list_tenant_models(db, tenant_id),
					author(),
				),
			),
		);

		await audit(tenant_id, {
			action: asked.run_id
				? 'factory.starter_change_queued'
				: 'factory.starter_change_failed',
			message: asked.run_id
				? `Asked for a change to starter ${asked.starter_name}.`
				: `Could not start a change to starter ${asked.starter_name}.`,
			entities: asked.run_id ? [run_entity(asked.run_id)] : [],
			data: {
				starter_id,
				change_id: asked.change_id,
				name: asked.starter_name,
			},
		});
		await get_starter_change(starter_id).refresh();

		return asked;
	},
);

/** Writes a waiting proposal to its starter, as its next version. */
export const apply_starter_change = command(id, async (change_id) => {
	const membership = membership_for('update:agent');

	const applied = found(
		await checked(() =>
			core_apply_starter_change(
				db,
				membership.tenant_id,
				change_id,
				author(),
			),
		),
	);

	await audit(membership.tenant_id, {
		action: 'factory.starter_changed',
		message: `Applied a proposed change to starter ${applied.starter_name}.`,
		entities: [],
		data: {
			starter_id: applied.starter_id,
			change_id,
			name: applied.starter_name,
		},
	});
	await Promise.all([
		get_starter_change(applied.starter_id).refresh(),
		get_starter_overview(applied.starter_id).refresh(),
		get_starter_overviews().refresh(),
		get_factory_starters().refresh(),
	]);

	return applied;
});

/** Discards a waiting proposal; the starter is not changed. */
export const discard_starter_change = command(
	id,
	async (change_id) => {
		const membership = membership_for('update:agent');

		const discarded = found(
			await core_discard_starter_change(
				db,
				membership.tenant_id,
				change_id,
			),
		);

		await audit(membership.tenant_id, {
			action: 'factory.starter_change_discarded',
			message: `Discarded a proposed change to starter ${discarded.starter_name}.`,
			entities: [],
			data: {
				starter_id: discarded.starter_id,
				change_id,
				name: discarded.starter_name,
			},
		});
		await get_starter_change(discarded.starter_id).refresh();

		return discarded;
	},
);

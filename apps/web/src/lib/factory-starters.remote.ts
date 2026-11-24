import { get_factory } from '#lib/factories.remote.js';
import { audit } from '#lib/server/audit.js';
import { db } from '#lib/server/db.js';
import {
	checked,
	found,
	membership_for,
} from '#lib/server/guards.js';
import { command, query } from '$app/server';
import {
	delete_factory_starter as core_delete_factory_starter,
	get_factory_starters as core_get_factory_starters,
	rename_factory_starter as core_rename_factory_starter,
	save_factory_as_starter as core_save_factory_as_starter,
	update_starter_from_factory as core_update_starter_from_factory,
} from '@werkerai/core';
import * as v from 'valibot';

const id = v.pipe(v.string(), v.minLength(1));

const factory_entity = (factory_id: string, label: string) =>
	({
		type: 'factory',
		id: factory_id,
		label,
		role: 'related',
	}) as const;

/** The saved teams new factories can be created from. */
export const get_factory_starters = query(() => {
	const membership = membership_for('view:agent');

	return core_get_factory_starters(db, membership.tenant_id);
});

/** Saves a factory as it is now as a new starter, named after it. */
export const save_factory_as_starter = command(
	id,
	async (factory_id) => {
		const membership = membership_for('update:agent');

		const starter = found(
			await checked(() =>
				core_save_factory_as_starter(
					db,
					membership.tenant_id,
					factory_id,
				),
			),
		);

		await audit(membership.tenant_id, {
			action: 'factory.starter_created',
			message: `Saved a factory as starter ${starter.name}.`,
			entities: [factory_entity(factory_id, starter.name)],
			data: { starter_id: starter.id, name: starter.name },
		});
		await get_factory(factory_id).refresh();
		await get_factory_starters().refresh();

		return starter;
	},
);

/** Writes a factory as it is now back to the starter it came from. */
export const update_factory_starter = command(
	id,
	async (factory_id) => {
		const membership = membership_for('update:agent');

		const starter = found(
			await checked(() =>
				core_update_starter_from_factory(
					db,
					membership.tenant_id,
					factory_id,
				),
			),
		);

		await audit(membership.tenant_id, {
			action: 'factory.starter_updated',
			message: `Updated starter ${starter.name} from a factory.`,
			entities: [factory_entity(factory_id, starter.name)],
			data: {
				starter_id: starter.id,
				name: starter.name,
				content: true,
			},
		});
		await get_factory_starters().refresh();

		return starter;
	},
);

export const rename_factory_starter = command(
	v.object({ starter_id: id, name: id, description: v.string() }),
	async ({ starter_id, ...input }) => {
		const membership = membership_for('update:agent');

		found(
			await checked(() =>
				core_rename_factory_starter(
					db,
					membership.tenant_id,
					starter_id,
					input,
				),
			),
		);
		await audit(membership.tenant_id, {
			action: 'factory.starter_updated',
			message: `Renamed a starter to ${input.name.trim()}.`,
			entities: [],
			data: { starter_id, name: input.name.trim(), content: false },
		});
		await get_factory_starters().refresh();
	},
);

/** Factories created from the starter keep their teams. */
export const delete_factory_starter = command(
	id,
	async (starter_id) => {
		const membership = membership_for('update:agent');

		const name = found(
			await core_delete_factory_starter(
				db,
				membership.tenant_id,
				starter_id,
			),
		);

		await audit(membership.tenant_id, {
			action: 'factory.starter_deleted',
			message: `Deleted starter ${name}.`,
			entities: [],
			data: { starter_id, name },
		});
		await get_factory_starters().refresh();
	},
);

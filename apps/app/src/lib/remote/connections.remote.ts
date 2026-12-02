import {
	get_connections,
	get_models,
} from '#lib/remote/admin.remote.js';
import {
	connection_id_schema,
	connection_schema,
	managed_connection_input,
} from '#lib/connections/schemas.js';
import {
	get_capabilities,
	get_run_models,
} from '#lib/remote/runs.remote.js';
import { audit } from '#lib/server/audit.js';
import { db } from '#lib/server/db.js';
import {
	checked,
	checked_form,
	membership_for,
} from '#lib/server/auth/guards.js';
import {
	WERKER_SEAL_PUBLIC_KEY,
	WERKER_SECRET_KEY,
} from '$app/env/private';
import { command, form, query } from '$app/server';
import {
	check_workspace_connection,
	has_permission,
	model_adapters,
	read_seal_key,
	remove_workspace_connection,
	save_workspace_connection,
	short,
} from '@werkerai/core';

export const get_connection_adapters = query(() => {
	const membership = membership_for('view:connection');

	return {
		adapters: model_adapters(),
		can_create: has_permission(membership, 'create:connection'),
		can_update: has_permission(membership, 'update:connection'),
		can_delete: has_permission(membership, 'delete:connection'),
	};
});

async function refresh_connections() {
	await Promise.all([
		get_connections().refresh(),
		get_models().refresh(),
		get_run_models().refresh(),
		get_capabilities().refresh(),
	]);
}

// Keep the original form export and adapter/_key inputs for model onboarding.
// An ID switches to update permission; the backend scopes that ID to
// the workspace.
export const create_connection = form(
	connection_schema,
	async (input) => {
		const membership = membership_for(
			input.id ? 'update:connection' : 'create:connection',
		);

		const connection_id = await checked_form(() =>
			save_workspace_connection(
				db,
				membership.workspace_id,
				managed_connection_input(input),
				// Seals only: the web app cannot open a stored credential.
				read_seal_key(WERKER_SEAL_PUBLIC_KEY, WERKER_SECRET_KEY),
			),
		);

		const label = input.name?.trim() || input.adapter;

		await audit(membership.workspace_id, {
			action: 'connection.saved',
			message: `${input.id ? 'Changed' : 'Connected'} ${label}.`,
			entities: [
				{
					type: 'connection',
					id: connection_id,
					label,
					role: 'primary',
				},
			],
			data: { adapter: input.adapter, changed: !!input.id },
		});

		await refresh_connections();

		return { saved: true };
	},
);

export const test_connection = command(
	connection_id_schema,
	async (id) => {
		const membership = membership_for('update:connection');

		// The refresh is inside too: it was, so its TypeError is a 400 as well.
		return checked(async () => {
			// A worker runs the check; only it can open the credential.
			const result = await check_workspace_connection(
				db,
				membership.workspace_id,
				id,
			);

			await get_connections().refresh();

			return result;
		});
	},
);

export const delete_connection = command(
	connection_id_schema,
	async (id) => {
		const membership = membership_for('delete:connection');

		await checked(() =>
			remove_workspace_connection(db, membership.workspace_id, id),
		);

		await audit(membership.workspace_id, {
			action: 'connection.removed',
			message: `Disconnected connection ${short(id)}.`,
			entities: [
				{
					type: 'connection',
					id,
					label: short(id),
					role: 'primary',
				},
			],
		});

		await refresh_connections();
	},
);

import { audit, short } from '#lib/server/audit.js';
import { get_connections, get_models } from '#lib/admin.remote.js';
import {
	connection_id_schema,
	connection_schema,
	managed_connection_input,
} from '#lib/connection-schemas.js';
import {
	get_capabilities,
	get_run_models,
} from '#lib/runs.remote.js';
import { require_permission } from '#lib/server/access.js';
import { db } from '#lib/server/db.js';
import {
	WERKER_SEAL_PUBLIC_KEY,
	WERKER_SECRET_KEY,
} from '$app/env/private';
import { command, form, getRequestEvent, query } from '$app/server';
import { error, invalid } from '@sveltejs/kit';
import {
	check_tenant_connection,
	has_permission,
	model_adapters,
	read_seal_key,
	remove_tenant_connection,
	save_tenant_connection,
} from '@werkerai/core';

const membership_for = (
	permission:
		| 'create:connection'
		| 'update:connection'
		| 'delete:connection'
		| 'view:connection',
) =>
	require_permission(getRequestEvent(), permission, {
		redirect_to_sign_in: false,
	});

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
// An ID switches to update permission; the backend scopes that ID to the tenant.
export const create_connection = form(
	connection_schema,
	async (input) => {
		const membership = membership_for(
			input.id ? 'update:connection' : 'create:connection',
		);

		let connection_id: string;

		try {
			connection_id = await save_tenant_connection(
				db,
				membership.tenant_id,
				managed_connection_input(input),
				// Seals only: the web app cannot open a stored credential.
				read_seal_key(WERKER_SEAL_PUBLIC_KEY, WERKER_SECRET_KEY),
			);
		} catch (failure) {
			if (failure instanceof TypeError) invalid(failure.message);
			throw failure;
		}

		const label = input.name?.trim() || input.adapter;

		await audit(membership.tenant_id, {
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

		try {
			// A worker runs the check; only it can open the credential.
			const result = await check_tenant_connection(
				db,
				membership.tenant_id,
				id,
			);

			await get_connections().refresh();

			return result;
		} catch (failure) {
			if (failure instanceof TypeError) error(400, failure.message);
			throw failure;
		}
	},
);

export const delete_connection = command(
	connection_id_schema,
	async (id) => {
		const membership = membership_for('delete:connection');

		try {
			await remove_tenant_connection(db, membership.tenant_id, id);
		} catch (failure) {
			if (failure instanceof TypeError) error(400, failure.message);
			throw failure;
		}

		await audit(membership.tenant_id, {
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

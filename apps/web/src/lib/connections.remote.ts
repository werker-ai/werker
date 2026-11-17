import { get_connections, get_models } from '#lib/admin.remote.js';
import { connection_schema } from '#lib/connection-schemas.js';
import { get_run_models } from '#lib/runs.remote.js';
import { require_permission } from '#lib/server/access.js';
import { db } from '#lib/server/db.js';
import { WERKER_SECRET_KEY } from '$app/env/private';
import { form, getRequestEvent, query } from '$app/server';
import { invalid } from '@sveltejs/kit';
import {
	add_provider_connection,
	has_permission,
	model_adapters,
	read_master_key,
} from '@werkerai/core';

const can_create = () =>
	require_permission(getRequestEvent(), 'create:connection', {
		redirect_to_sign_in: false,
	});

export const get_connection_adapters = query(() => {
	const membership = require_permission(
		getRequestEvent(),
		'view:connection',
		{ redirect_to_sign_in: false },
	);

	return {
		adapters: model_adapters(),
		can_create: has_permission(membership, 'create:connection'),
	};
});

export const create_connection = form(
	connection_schema,
	async ({ adapter, _key }) => {
		const membership = can_create();

		try {
			await add_provider_connection(db, membership.tenant_id, {
				adapter,
				key: _key,
				master_key: read_master_key(WERKER_SECRET_KEY),
			});
		} catch (failure) {
			if (failure instanceof TypeError) invalid(failure.message);
			throw failure;
		}

		await Promise.all([
			get_connections().refresh(),
			get_models().refresh(),
			get_run_models().refresh(),
		]);

		return { saved: true };
	},
);

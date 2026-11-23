import {
	require_instance_admin,
	require_permission,
} from '#lib/server/access.js';
import { audit } from '#lib/server/audit.js';
import { db } from '#lib/server/db.js';
import { command, getRequestEvent, query } from '$app/server';
import { error } from '@sveltejs/kit';
import {
	get_cost_rollups as core_get_cost_rollups,
	get_failures as core_get_failures,
	get_prices as core_get_prices,
	get_run_trace as core_get_run_trace,
	get_observability_overview,
	set_prices,
} from '@werkerai/core';
import {
	observability_ranges,
	sandbox_adapter_names,
} from '@werkerai/domain';
import * as v from 'valibot';

const runs_membership = () =>
	require_permission(getRequestEvent(), 'view:run', {
		redirect_to_sign_in: false,
	});

const range = v.picklist(
	observability_ranges.map((item) => item.key),
);

/** A run's trace and what it cost; only the tenant's own runs. */
export const get_run_trace = query(v.string(), async (id) => {
	const membership = runs_membership();

	const trace = await core_get_run_trace(
		db,
		membership.tenant_id,
		id,
	);

	if (!trace) error(404, 'Not found');

	return trace;
});

/** The tenant's runs over a range: totals, per day, per tool, per run. */
export const get_overview = query(
	v.object({
		range,
		time_zone: v.pipe(v.string(), v.maxLength(64)),
	}),
	({ range: chosen, time_zone }) => {
		const membership = runs_membership();

		return get_observability_overview(
			db,
			membership.tenant_id,
			chosen,
			time_zone,
		);
	},
);

/** Failed tool and model calls over a range, newest first. */
export const get_failures = query(range, (chosen) => {
	const membership = runs_membership();

	return core_get_failures(db, membership.tenant_id, chosen);
});

/** Cost per agent, workflow and factory over a range. */
export const get_cost_rollups = query(range, (chosen) => {
	const membership = runs_membership();

	return core_get_cost_rollups(db, membership.tenant_id, chosen);
});

/** The instance's price list, for instance admins. */
export const get_prices = query(() => {
	require_instance_admin(getRequestEvent());

	return core_get_prices(db);
});

const price = v.nullable(v.pipe(v.number(), v.minValue(0)));

/** Replaces the instance's price list. */
export const save_prices = command(
	v.object({
		sandboxes: v.array(
			v.object({
				adapter: v.picklist(sandbox_adapter_names),
				cpu_second: price,
				gib_second: price,
			}),
		),
		services: v.array(
			v.object({
				service: v.pipe(v.string(), v.trim(), v.minLength(1)),
				per_call: v.pipe(v.number(), v.minValue(0)),
			}),
		),
	}),
	async (prices) => {
		require_instance_admin(getRequestEvent());

		try {
			await set_prices(db, prices);
		} catch (failure) {
			if (failure instanceof TypeError) error(400, failure.message);
			throw failure;
		}

		await audit(null, {
			action: 'instance.prices_changed',
			message:
				'Changed the prices of sandbox time and service calls.',
			entities: [
				{
					type: 'instance',
					id: 'instance',
					label: 'Instance',
					role: 'primary',
				},
			],
			data: {
				sandbox_prices: prices.sandboxes.length,
				service_prices: prices.services.length,
			},
		});
		void get_prices().refresh();
	},
);

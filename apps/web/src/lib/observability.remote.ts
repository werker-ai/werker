import { time_zone_schema } from '#lib/remote-schemas.js';
import { audit, instance_entity } from '#lib/server/audit.js';
import { db } from '#lib/server/db.js';
import {
	checked,
	found,
	instance_admin,
	membership_for,
} from '#lib/server/guards.js';
import { command, query } from '$app/server';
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

const range = v.picklist(
	observability_ranges.map((item) => item.key),
);

/** A run's trace and what it cost; only the tenant's own runs. */
export const get_run_trace = query(v.string(), async (id) => {
	const membership = membership_for('view:run');

	return found(
		await core_get_run_trace(db, membership.tenant_id, id),
	);
});

/** The tenant's runs over a range: totals, per day, per tool, per run. */
export const get_overview = query(
	v.object({
		range,
		time_zone: time_zone_schema,
	}),
	({ range: chosen, time_zone }) => {
		const membership = membership_for('view:run');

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
	const membership = membership_for('view:run');

	return core_get_failures(db, membership.tenant_id, chosen);
});

/** Cost per agent, workflow and factory over a range. */
export const get_cost_rollups = query(range, (chosen) => {
	const membership = membership_for('view:run');

	return core_get_cost_rollups(db, membership.tenant_id, chosen);
});

/** The instance's price list, for instance admins. */
export const get_prices = query(() => {
	instance_admin();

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
		instance_admin();

		await checked(() => set_prices(db, prices));

		await audit(null, {
			action: 'instance.prices_changed',
			message:
				'Changed the prices of sandbox time and service calls.',
			entities: [instance_entity],
			data: {
				sandbox_prices: prices.sandboxes.length,
				service_prices: prices.services.length,
			},
		});
		void get_prices().refresh();
	},
);

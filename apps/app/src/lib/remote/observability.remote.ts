import { audit, instance_entity } from '#lib/server/audit.js';
import {
	checked,
	found,
	instance_admin,
	membership_for,
} from '#lib/server/auth/guards.js';
import { db } from '#lib/server/db.js';
import { command, query } from '$app/server';
import {
	get_cost_detail as core_get_cost_detail,
	get_cost_rows as core_get_cost_rows,
	get_prices as core_get_prices,
	get_room_metrics as core_get_room_metrics,
	get_run_trace as core_get_run_trace,
	get_span_text as core_get_span_text,
	get_work_breakdown as core_get_work_breakdown,
	get_work_metrics as core_get_work_metrics,
	get_failures_page,
	get_observability_overview,
	get_runs_page,
	get_tool_stats,
	list_query_schema,
	set_prices,
	time_zone_schema,
} from '@werkerai/core';
import {
	observability_ranges,
	sandbox_adapter_names,
	work_dimensions,
} from '@werkerai/domain';
import * as v from 'valibot';

const range = v.picklist(
	observability_ranges.map((item) => item.key),
);

/** A run's trace and what it cost; only the workspace's own runs. */
export const get_run_trace = query(v.string(), async (id) => {
	const membership = membership_for('view:run');

	return found(
		await core_get_run_trace(db, membership.workspace_id, id),
	);
});

/**
 * What one span of a run's trace said, read when its details open; null
 * for a span with no text of its own. Only the workspace's own runs.
 */
export const get_span_text = query(
	v.object({ run_id: v.string(), span_id: v.string() }),
	({ run_id, span_id }) => {
		const membership = membership_for('view:run');

		return core_get_span_text(
			db,
			membership.workspace_id,
			run_id,
			span_id,
		);
	},
);

/** The workspace's runs over a range: totals, per day, per tool, per run. */
export const get_overview = query(
	v.object({
		range,
		time_zone: time_zone_schema,
	}),
	({ range: chosen, time_zone }) => {
		const membership = membership_for('view:run');

		return get_observability_overview(
			db,
			membership.workspace_id,
			chosen,
			time_zone,
		);
	},
);

/**
 * A page of the runs active over a range, searched, filtered and
 * sorted in the database, with what every run in the range cost.
 */
export const get_runs = query(
	v.object({ range, list: list_query_schema }),
	({ range: chosen, list }) => {
		const membership = membership_for('view:run');

		return get_runs_page(db, membership.workspace_id, chosen, list);
	},
);

/** Per tool over a range, most total time first. */
export const get_tools = query(range, (chosen) => {
	const membership = membership_for('view:run');

	return get_tool_stats(db, membership.workspace_id, chosen);
});

/** A page of the failed tool and model calls over a range. */
export const get_failures = query(
	v.object({ range, list: list_query_schema }),
	({ range: chosen, list }) => {
		const membership = membership_for('view:run');

		return get_failures_page(
			db,
			membership.workspace_id,
			chosen,
			list,
		);
	},
);

/** Cost per workflow, factory and agent over a range. */
export const get_cost_rows = query(range, (chosen) => {
	const membership = membership_for('view:run');

	return core_get_cost_rows(db, membership.workspace_id, chosen);
});

/** What one row of the costs holds, read when it is opened. */
export const get_cost_detail = query(
	v.object({
		kind: v.picklist(['agent', 'workflow', 'factory']),
		id: v.string(),
		range,
	}),
	({ range: chosen, ...row }) => {
		const membership = membership_for('view:run');

		return core_get_cost_detail(
			db,
			membership.workspace_id,
			row,
			chosen,
		);
	},
);

const work_scope = v.variant('kind', [
	v.object({ kind: v.literal('workspace') }),
	v.object({
		kind: v.picklist(['workflow', 'agent', 'factory', 'room']),
		id: v.string(),
	}),
]);

/**
 * The five metrics per piece of work, for the workspace or for one
 * workflow, agent, factory or room, with the change from the period
 * before.
 */
export const get_work_metrics = query(
	v.object({ scope: work_scope, range }),
	({ scope, range: chosen }) => {
		const membership = membership_for('view:run');

		return core_get_work_metrics(
			db,
			membership.workspace_id,
			scope,
			chosen,
		);
	},
);

/**
 * A scope's metrics over a range, split by the version, the model or
 * the task of each piece of work.
 */
export const get_work_breakdown = query(
	v.object({
		scope: work_scope,
		by: v.picklist(work_dimensions),
		range,
	}),
	({ scope, by, range: chosen }) => {
		const membership = membership_for('view:run');

		return core_get_work_breakdown(
			db,
			membership.workspace_id,
			scope,
			by,
			chosen,
		);
	},
);

/** A factory's rooms over a range: the requests sent in each. */
export const get_room_metrics = query(
	v.object({ factory_id: v.string(), range }),
	({ factory_id, range: chosen }) => {
		const membership = membership_for('view:run');

		return core_get_room_metrics(
			db,
			membership.workspace_id,
			factory_id,
			chosen,
		);
	},
);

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

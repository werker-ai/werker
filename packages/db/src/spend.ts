import {
	sandbox_adapter_names,
	type PriceList,
	type SandboxAdapterName,
	type SandboxUsage,
	type ServiceCalls,
} from '@werkerai/domain';
import type { Db, Queryable } from './client.ts';
import { interventions } from './interventions.ts';

/**
 * Sandbox running time from the audit log's sandbox events, one row
 * per sandbox, with the CPUs and memory its events recorded: each
 * stretch from `sandbox.created` or `sandbox.started` to the next
 * `sandbox.stopped` or `sandbox.deleted`. One run, or every run since
 * a time.
 */
async function sandbox_usage(
	client: Queryable,
	filter: { run_id: string } | { since: Date },
) {
	const { rows } = await client.query<SandboxUsage>(
		`WITH marks AS (
		   SELECT s.entity_id AS sandbox, r.entity_id AS run_id,
		          e.action, e.at, e.data,
		          lead(e.at) OVER (
		            PARTITION BY s.entity_id ORDER BY e.at, e.id) AS next_at
		   FROM audit_events e
		   JOIN audit_event_entities s
		     ON s.event_id = e.id AND s.entity_type = 'sandbox'
		   JOIN audit_event_entities r
		     ON r.event_id = e.id AND r.entity_type = 'run'
		   WHERE e.action LIKE 'sandbox.%'
		     AND ($1::text IS NULL OR r.entity_id = $1)
		     AND ($2::timestamptz IS NULL OR e.at >= $2)
		 )
		 SELECT max(run_id) AS run_id, max(data->>'adapter') AS adapter,
		        max((data->>'cpus')::float) AS cpus,
		        max((data->>'memory_mb')::float) AS memory_mb,
		        coalesce(sum(extract(epoch FROM
		          coalesce(next_at, now()) - at)) FILTER (
		            WHERE action IN ('sandbox.created', 'sandbox.started')
		          ), 0)::float AS seconds
		 FROM marks
		 GROUP BY sandbox`,
		'run_id' in filter ? [filter.run_id, null] : [null, filter.since],
	);

	return rows;
}

/** Calls per service and run, from `service.called` events. */
async function service_calls(
	client: Queryable,
	filter: { run_id: string } | { since: Date },
) {
	const { rows } = await client.query<ServiceCalls>(
		`SELECT r.entity_id AS run_id,
		        coalesce(e.data->>'service', e.data->>'adapter', 'unknown') AS service,
		        count(*)::int AS calls
		 FROM audit_events e
		 JOIN audit_event_entities r
		   ON r.event_id = e.id AND r.entity_type = 'run'
		 WHERE e.action = 'service.called'
		   AND ($1::text IS NULL OR r.entity_id = $1)
		   AND ($2::timestamptz IS NULL OR e.at >= $2)
		 GROUP BY r.entity_id, 2
		 ORDER BY 2`,
		'run_id' in filter ? [filter.run_id, null] : [null, filter.since],
	);

	return rows;
}

/** A run's sandbox time and service calls, from its audit events. */
export function read_run_meters(
	db: Db,
	tenant_id: string,
	run_id: string,
) {
	return db.with_tenant(tenant_id, async (client) => ({
		sandboxes: await sandbox_usage(client, { run_id }),
		services: await service_calls(client, { run_id }),
	}));
}

/** The run's model total from `run_usage`, the authoritative figure. */
export function read_run_usage_total(
	db: Db,
	tenant_id: string,
	run_id: string,
) {
	return db.with_tenant(tenant_id, async (client) => {
		const { rows } = await client.query<{
			cost: number;
			tokens: number;
		}>(
			`SELECT coalesce(sum(cost), 0)::float AS cost,
			        coalesce(sum(input_tokens + output_tokens), 0)::float AS tokens
			 FROM run_usage WHERE run_id = $1`,
			[run_id],
		);

		return rows[0] ?? { cost: 0, tokens: 0 };
	});
}

/** One run's model spend, split by the agent each step ran as. */
export type RunSpend = {
	readonly run_id: string;
	/** The step's agent, else the run's or its factory member's. */
	readonly agent_id: string | null;
	readonly agent_name: string | null;
	/** The run's own single agent, when it has one. */
	readonly run_agent_id: string | null;
	readonly workflow_id: string | null;
	readonly workflow_name: string | null;
	readonly factory_id: string | null;
	readonly factory_name: string | null;
	readonly model_cost: number;
	readonly turns: number;
};

/**
 * What the tenant's work since a time is made of, for roll-ups per
 * agent, workflow and factory: model spend per run and agent, and each
 * run's sandbox time, service calls and the times a person stepped in.
 */
export function read_spend(db: Db, tenant_id: string, since: Date) {
	return db.with_tenant(tenant_id, async (client) => {
		const { rows } = await client.query<RunSpend>(
			`WITH spent AS (
			   SELECT s.run_id,
			          coalesce(r.workflow->'steps'->(s.step_position)->'agent'->>'id',
			            ft.agent_id::text, r.agent_id::text) AS agent_id,
			          sum(s.cost_usd)::float AS model_cost,
			          count(*) FILTER (WHERE s.kind = 'turn')::int AS turns
			   FROM run_spans s
			   JOIN runs r ON r.id = s.run_id
			   LEFT JOIN factory_turns ft ON ft.run_id = r.id
			   WHERE s.started_at >= $1
			   GROUP BY 1, 2
			 )
			 SELECT p.run_id, p.agent_id, ag.name AS agent_name,
			        coalesce(ft.agent_id::text, r.agent_id::text) AS run_agent_id,
			        r.workflow_id::text AS workflow_id, w.name AS workflow_name,
			        f.id::text AS factory_id, f.name AS factory_name,
			        p.model_cost, p.turns
			 FROM spent p
			 JOIN runs r ON r.id = p.run_id
			 LEFT JOIN factory_turns ft ON ft.run_id = r.id
			 -- Writing a factory's team from its brief is its factory's spend.
			 LEFT JOIN factory_team_setups ts ON ts.run_id = r.id
			 LEFT JOIN agents ag ON ag.id::text = p.agent_id
			 LEFT JOIN workflows w ON w.id = r.workflow_id
			 LEFT JOIN factories f ON f.id = coalesce(ft.factory_id, ts.factory_id)`,
			[since],
		);

		return {
			runs: rows,
			sandboxes: await sandbox_usage(client, { since }),
			services: await service_calls(client, { since }),
			interventions: await interventions(client, { since }),
		};
	});
}

const is_adapter = (name: string): name is SandboxAdapterName =>
	sandbox_adapter_names.some((adapter) => adapter === name);

/** The instance's price list. */
export async function read_prices(db: Db): Promise<PriceList> {
	const { rows } = await db.query<{
		kind: 'sandbox' | 'service';
		key: string;
		cpu_second: number | null;
		gib_second: number | null;
		per_call: number | null;
	}>(
		`SELECT kind, key, cpu_second::float, gib_second::float, per_call::float
		 FROM instance_prices ORDER BY kind, key`,
	);

	return {
		sandboxes: rows.flatMap((row) =>
			row.kind === 'sandbox' && is_adapter(row.key)
				? [
						{
							adapter: row.key,
							cpu_second: row.cpu_second,
							gib_second: row.gib_second,
						},
					]
				: [],
		),
		services: rows.flatMap((row) =>
			row.kind === 'service' && row.per_call !== null
				? [{ service: row.key, per_call: row.per_call }]
				: [],
		),
	};
}

/**
 * Replaces the instance's price list. The caller has checked that the
 * user is an instance admin.
 */
export async function write_prices(db: Db, prices: PriceList) {
	await db.query('SELECT set_instance_prices($1)', [
		JSON.stringify([
			...prices.sandboxes.map((price) => ({
				kind: 'sandbox',
				key: price.adapter,
				cpu_second: price.cpu_second,
				gib_second: price.gib_second,
				per_call: null,
			})),
			...prices.services.map((price) => ({
				kind: 'service',
				key: price.service,
				cpu_second: null,
				gib_second: null,
				per_call: price.per_call,
			})),
		]),
	]);
}

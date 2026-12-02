import type {
	CostKind,
	CostRow,
	CostShare,
	CostSums,
	CostWork,
} from '@werkerai/domain';
import type { Db, Queryable } from '../client/client.ts';
import { finished_statuses } from '../statuses.ts';
import { work_units } from './metrics.ts';

/** Cost parts and tokens added up over rows `u`. */
const sums = `sum(u.model_cost)::float AS model_cost,
	sum(u.sandbox_seconds)::float AS sandbox_seconds,
	sum(u.sandbox_cost)::float AS sandbox_cost,
	sum(u.service_calls)::int AS service_calls,
	sum(u.service_cost)::float AS service_cost,
	sum(u.cost)::float AS total,
	bool_and(u.sandbox_complete) AS sandbox_complete,
	bool_and(u.service_complete) AS service_complete,
	sum(u.input_tokens)::float AS input_tokens,
	sum(u.output_tokens)::float AS output_tokens,
	sum(u.cache_read_tokens)::float AS cache_read_tokens,
	sum(u.cache_write_tokens)::float AS cache_write_tokens`;

/** A workflow's or factory's column in `run_totals`, and its names. */
const owners = {
	workflow: { column: 'workflow_id', table: 'workflows' },
	factory: { column: 'factory_id', table: 'factories' },
} as const;

type Owner = keyof typeof owners;

/** One row per workflow, or per factory, over its pieces of work. */
async function owner_rows(
	client: Queryable,
	kind: Owner,
	since: Date,
) {
	const { column, table } = owners[kind];

	const { rows } = await client.query<CostRow>(
		`SELECT '${kind}' AS kind, u.key::text AS id,
		        coalesce(n.name, left(u.key::text, 8)) AS name,
		        (n.id IS NULL) AS missing,
		        count(*)::int AS work,
		        (percentile_cont(0.5) WITHIN GROUP (ORDER BY u.cost)
		          FILTER (WHERE u.finished))::float AS cost_typical,
		        ${sums}
		 FROM (${work_units(
				`work_started_at >= $1 AND ${column} IS NOT NULL`,
				{ key: column },
			)}) u
		 LEFT JOIN ${table} n ON n.id = u.key
		 GROUP BY u.key, n.id, n.name`,
		[since],
	);

	return rows;
}

/**
 * An agent's part of a run `t` it has a row `a` in: its model spend,
 * and the run's sandbox time and service calls when the run was its
 * own.
 */
const agent_part = `SELECT a.agent_id, t.run_id, t.work_started_at,
	t.thread_id::text AS thread_id, t.factory_id::text AS factory_id,
	t.status IN ${finished_statuses} AS finished,
	t.status = 'done' AS done,
	a.model_cost::float AS model_cost,
	(CASE WHEN own THEN t.sandbox_seconds ELSE 0 END)::float
	  AS sandbox_seconds,
	(CASE WHEN own THEN coalesce(t.sandbox_cost, 0) ELSE 0 END)::float
	  AS sandbox_cost,
	(CASE WHEN own THEN t.service_calls ELSE 0 END)::int AS service_calls,
	(CASE WHEN own THEN coalesce(t.service_cost, 0) ELSE 0 END)::float
	  AS service_cost,
	(a.model_cost + CASE WHEN own THEN coalesce(t.sandbox_cost, 0)
	  + coalesce(t.service_cost, 0) ELSE 0 END)::float AS cost,
	(NOT own OR t.sandbox_cost IS NOT NULL) AS sandbox_complete,
	(NOT own OR t.service_cost IS NOT NULL) AS service_complete,
	a.input_tokens::float AS input_tokens,
	a.output_tokens::float AS output_tokens,
	a.cache_read_tokens::float AS cache_read_tokens,
	a.cache_write_tokens::float AS cache_write_tokens
 FROM observability.run_agent_totals a
 JOIN observability.run_totals t ON t.run_id = a.run_id
 CROSS JOIN LATERAL (
   SELECT coalesce(t.agent_id = a.agent_id, false) AS own) o
 WHERE t.work_started_at >= $1`;

/** One row per agent, over the runs it took part in. */
async function agent_rows(client: Queryable, since: Date) {
	const { rows } = await client.query<CostRow>(
		`SELECT 'agent' AS kind, u.agent_id::text AS id,
		        coalesce(n.name, left(u.agent_id::text, 8)) AS name,
		        (n.id IS NULL) AS missing,
		        count(*)::int AS work,
		        (percentile_cont(0.5) WITHIN GROUP (ORDER BY u.cost)
		          FILTER (WHERE u.finished))::float AS cost_typical,
		        ${sums}
		 FROM (${agent_part}) u
		 LEFT JOIN agents n ON n.id = u.agent_id
		 GROUP BY u.agent_id, n.id, n.name`,
		[since],
	);

	return rows;
}

const no_cost: CostSums = {
	model_cost: 0,
	sandbox_seconds: 0,
	sandbox_cost: 0,
	service_calls: 0,
	service_cost: 0,
	total: 0,
	sandbox_complete: true,
	service_complete: true,
};

/**
 * What the workspace's work since a time cost: a row per workflow, per
 * factory and per agent, and the total, each run counted once.
 */
export function read_cost_rows(
	db: Db,
	workspace_id: string,
	since: Date,
) {
	return db.with_workspace(workspace_id, async (client) => {
		const total = await client.query<CostSums>(
			`SELECT coalesce(sum(model_cost), 0)::float AS model_cost,
			        coalesce(sum(sandbox_seconds), 0)::float AS sandbox_seconds,
			        coalesce(sum(sandbox_cost), 0)::float AS sandbox_cost,
			        coalesce(sum(service_calls), 0)::int AS service_calls,
			        coalesce(sum(service_cost), 0)::float AS service_cost,
			        coalesce(sum(model_cost + coalesce(sandbox_cost, 0)
			          + coalesce(service_cost, 0)), 0)::float AS total,
			        coalesce(bool_and(sandbox_cost IS NOT NULL), true)
			          AS sandbox_complete,
			        coalesce(bool_and(service_cost IS NOT NULL), true)
			          AS service_complete
			 FROM observability.run_totals WHERE work_started_at >= $1`,
			[since],
		);

		return {
			workflows: await owner_rows(client, 'workflow', since),
			factories: await owner_rows(client, 'factory', since),
			agents: await agent_rows(client, since),
			total: total.rows[0] ?? no_cost,
		};
	});
}

const iso = (column: string) =>
	`to_char(${column} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`;

/** The first line of some text, shortened. */
const first_line = (column: string) =>
	`left(split_part(btrim(${column}), E'\\n', 1), 120)`;

const work_columns = `u.finished, u.done, u.model_cost, u.sandbox_seconds,
	u.sandbox_cost, u.service_calls, u.service_cost, u.cost AS total,
	u.sandbox_complete, u.service_complete, u.input_tokens, u.output_tokens, u.cache_read_tokens,
	u.cache_write_tokens`;

/** A workflow's or factory's latest pieces of work. */
async function owner_work(
	client: Queryable,
	kind: Owner,
	id: string,
	since: Date,
	limit: number,
) {
	const { rows } = await client.query<CostWork>(
		`SELECT u.work_id::text AS work_id,
		        -- A request is opened in its room; anything else is a run.
		        CASE WHEN u.thread_id IS NULL THEN u.work_id::text END
		          AS run_id,
		        u.thread_id, u.factory_id,
		        coalesce(${first_line('m.content')},
		          ${first_line('r.instructions')}, '') AS title,
		        ${iso('u.started_at')} AS started_at, u.runs, ${work_columns}
		 FROM (${work_units(
				`work_started_at >= $1 AND ${owners[kind].column} = $2`,
			)}) u
		 LEFT JOIN factory_messages m ON m.id = u.work_id
		 LEFT JOIN runs r ON r.id = u.work_id
		 ORDER BY u.started_at DESC
		 LIMIT $3`,
		[since, id, limit],
	);

	return rows;
}

/** The latest runs an agent took part in, with its part of each. */
async function agent_work(
	client: Queryable,
	id: string,
	since: Date,
	limit: number,
) {
	const { rows } = await client.query<CostWork>(
		`SELECT u.run_id::text AS work_id, u.run_id::text AS run_id,
		        u.thread_id, u.factory_id,
		        ${first_line('r.instructions')} AS title,
		        ${iso('u.work_started_at')} AS started_at, 1 AS runs,
		        ${work_columns}
		 FROM (${agent_part} AND a.agent_id = $2) u
		 JOIN runs r ON r.id = u.run_id
		 ORDER BY u.work_started_at DESC
		 LIMIT $3`,
		[since, id, limit],
	);

	return rows;
}

/** A workflow's or factory's model spend per agent, most first. */
async function owner_agents(
	client: Queryable,
	kind: Owner,
	id: string,
	since: Date,
) {
	const { rows } = await client.query<CostShare>(
		`SELECT a.agent_id::text AS id,
		        coalesce(n.name, left(a.agent_id::text, 8)) AS name,
		        count(*)::int AS runs, sum(a.turns)::int AS turns,
		        sum(a.model_cost)::float AS model_cost,
		        sum(a.input_tokens)::float AS input_tokens,
		        sum(a.output_tokens)::float AS output_tokens,
		        sum(a.cache_read_tokens)::float AS cache_read_tokens,
		        sum(a.cache_write_tokens)::float AS cache_write_tokens
		 FROM observability.run_agent_totals a
		 JOIN observability.run_totals t ON t.run_id = a.run_id
		 LEFT JOIN agents n ON n.id = a.agent_id
		 WHERE t.work_started_at >= $1 AND t.${owners[kind].column} = $2
		 GROUP BY a.agent_id, n.name
		 ORDER BY model_cost DESC, turns DESC`,
		[since, id],
	);

	return rows;
}

/**
 * What a row of Costs holds: its latest pieces of work and, for a
 * workflow or factory, its model spend per agent.
 */
export function read_cost_detail(
	db: Db,
	workspace_id: string,
	row: { kind: CostKind; id: string },
	since: Date,
	limit: number,
) {
	return db.with_workspace(workspace_id, async (client) =>
		row.kind === 'agent'
			? {
					agents: [],
					work: await agent_work(client, row.id, since, limit),
				}
			: {
					agents: await owner_agents(client, row.kind, row.id, since),
					work: await owner_work(
						client,
						row.kind,
						row.id,
						since,
						limit,
					),
				},
	);
}

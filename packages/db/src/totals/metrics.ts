import type {
	RoomMetrics,
	WorkMetrics,
	WorkScope,
} from '@werkerai/domain';
import type { Db } from '../client/client.ts';
import { finished_statuses } from '../statuses.ts';

/**
 * `run_totals` rows as pieces of work: one row per `unit` (`work_id`,
 * so a factory request's turns are one; or `run_id`, for an agent's
 * own runs), with what its runs came to. `key` is carried through to
 * group by; `extra` is more to select of each piece of work, as
 * aggregates over its runs.
 */
export const work_units = (
	where: string,
	{ key = '', unit = 'work_id', extra = '' } = {},
) =>
	`SELECT ${key && `${key} AS key,`} ${extra && `${extra},`}
	        ${unit} AS work_id,
	        min(work_started_at) AS started_at,
	        min(thread_id::text) AS thread_id,
	        min(factory_id::text) AS factory_id,
	        bool_and(status IN ${finished_statuses}) AS finished,
	        bool_and(status = 'done') AS done,
	        count(*)::int AS runs,
	        sum(work_ms)::float AS work_ms,
	        sum(model_cost)::float AS model_cost,
	        sum(sandbox_seconds)::float AS sandbox_seconds,
	        coalesce(sum(sandbox_cost), 0)::float AS sandbox_cost,
	        sum(service_calls)::int AS service_calls,
	        coalesce(sum(service_cost), 0)::float AS service_cost,
	        (sum(model_cost) + coalesce(sum(sandbox_cost), 0)
	          + coalesce(sum(service_cost), 0))::float AS cost,
	        bool_and(sandbox_cost IS NOT NULL) AS sandbox_complete,
	        bool_and(service_cost IS NOT NULL) AS service_complete,
	        bool_and(sandbox_cost IS NOT NULL AND service_cost IS NOT NULL)
	          AS complete,
	        sum(interventions)::int AS interventions,
	        sum(input_tokens)::float AS input_tokens,
	        sum(output_tokens)::float AS output_tokens,
	        sum(cache_read_tokens)::float AS cache_read_tokens,
	        sum(cache_write_tokens)::float AS cache_write_tokens
	 FROM observability.run_totals
	 WHERE ${where}
	 GROUP BY ${key && `${key},`} ${unit}`;

/** The metrics over pieces of work `u`, apart from judge verdicts. */
export const measures = `count(*)::int AS started,
	count(*) FILTER (WHERE u.finished)::int AS finished,
	count(*) FILTER (WHERE u.finished AND u.done)::int AS done,
	coalesce(sum(u.cost), 0)::float AS cost_total,
	(percentile_cont(0.5) WITHIN GROUP (ORDER BY u.cost)
	  FILTER (WHERE u.finished))::float AS cost_typical,
	(percentile_cont(0.9) WITHIN GROUP (ORDER BY u.cost)
	  FILTER (WHERE u.finished))::float AS cost_high,
	(avg(u.cost) FILTER (WHERE u.finished))::float AS cost_mean,
	coalesce(bool_and(u.complete), true) AS complete,
	(percentile_cont(0.5) WITHIN GROUP (ORDER BY u.work_ms)
	  FILTER (WHERE u.finished))::float AS work_ms_typical,
	(percentile_cont(0.9) WITHIN GROUP (ORDER BY u.work_ms)
	  FILTER (WHERE u.finished))::float AS work_ms_high,
	coalesce(sum(u.interventions) FILTER (WHERE u.finished), 0)::int
	  AS interventions`;

/** The `run_totals` column a scope's ID is matched against. */
const scope_column = {
	workspace: null,
	workflow: 'workflow_id',
	agent: 'agent_id',
	factory: 'factory_id',
	room: 'thread_id',
} as const satisfies Record<WorkScope['kind'], string | null>;

/**
 * Which `run_totals` rows (aliased, when given) a scope takes since
 * `$1`; `id` is the parameter holding the scope's ID, null for the
 * whole workspace.
 */
export function scoped(
	kind: WorkScope['kind'],
	alias = '',
	id = '$3',
) {
	const column = scope_column[kind];

	return `${alias}work_started_at >= $1 AND ${
		column ? `${alias}${column} = ${id}` : `${id}::uuid IS NULL`
	}`;
}

/** A piece of work for a scope: an agent's is each of its runs. */
export const unit_of = (kind: WorkScope['kind']) =>
	kind === 'agent' ? 'run_id' : 'work_id';

export const no_work: WorkMetrics = {
	started: 0,
	finished: 0,
	done: 0,
	scored: 0,
	passed: 0,
	cost_total: 0,
	cost_typical: null,
	cost_high: null,
	cost_mean: null,
	complete: true,
	work_ms_typical: null,
	work_ms_high: null,
	interventions: 0,
};

type Measured = Omit<WorkMetrics, 'scored' | 'passed'>;

type Judged = Pick<WorkMetrics, 'scored' | 'passed'>;

/**
 * A scope's metrics over the pieces of work that began since `since`,
 * and over those that began in the period before it (from `before`).
 */
export function read_work_metrics(
	db: Db,
	workspace_id: string,
	scope: WorkScope,
	before: Date,
	since: Date,
) {
	const params = [before, since, 'id' in scope ? scope.id : null];

	return db.with_workspace(workspace_id, async (client) => {
		const measured = await client.query<
			Measured & { current: boolean }
		>(
			`SELECT (u.started_at >= $2) AS current, ${measures}
			 FROM (${work_units(scoped(scope.kind), {
					unit: unit_of(scope.kind),
				})}) u
			 GROUP BY 1`,
			params,
		);

		const judged = await client.query<Judged & { current: boolean }>(
			`SELECT (t.work_started_at >= $2) AS current,
			        count(*)::int AS scored,
			        count(*) FILTER (WHERE s.status = 'pass')::int AS passed
			 FROM observability.run_scores s
			 JOIN observability.run_totals t ON t.run_id = s.run_id
			 WHERE s.status IN ('pass', 'fail')
			   AND ${scoped(scope.kind, 't.')}
			 GROUP BY 1`,
			params,
		);

		const period = (now: boolean): WorkMetrics => {
			const { current: _measured, ...measures_of } =
				measured.rows.find((row) => row.current === now) ?? {};

			const { current: _judged, ...verdicts } =
				judged.rows.find((row) => row.current === now) ?? {};

			return { ...no_work, ...measures_of, ...verdicts };
		};

		return { current: period(true), previous: period(false) };
	});
}

/**
 * A factory's rooms over the requests sent in them since a time, the
 * most costly first. Rooms with no request in that time are left out.
 */
export function read_room_metrics(
	db: Db,
	workspace_id: string,
	factory_id: string,
	since: Date,
) {
	return db.with_workspace(workspace_id, async (client) => {
		const { rows } = await client.query<RoomMetrics>(
			`SELECT u.key::text AS thread_id, th.subject,
			        th.status = 'archived' AS archived, ${measures},
			        (percentile_cont(0.5) WITHIN GROUP (ORDER BY u.runs)
			          FILTER (WHERE u.finished))::float AS turns_typical
			 FROM (${work_units(
					'work_started_at >= $1 AND factory_id = $2 AND thread_id IS NOT NULL',
					{ key: 'thread_id' },
				)}) u
			 JOIN factory_threads th ON th.id = u.key
			 GROUP BY u.key, th.subject, th.status
			 ORDER BY cost_total DESC, th.subject`,
			[since, factory_id],
		);

		return rows;
	});
}

import type {
	WorkDimension,
	WorkGroup,
	WorkScope,
} from '@werkerai/domain';
import type { Db } from '../client/client.ts';
import { measures, scoped, unit_of, work_units } from './metrics.ts';

/** The saved version a scope's work is told apart by. */
const version_column = {
	workspace: null,
	workflow: 'workflow_version',
	agent: 'agent_version',
	factory: 'factory_version',
	room: 'factory_version',
} as const satisfies Record<WorkScope['kind'], string | null>;

/**
 * What a piece of work is grouped by, over its runs, as `dim` with a
 * `title`. A request's turns share its version and task; they may run
 * on different models, which reads as `mixed`.
 */
function dimension_of(kind: WorkScope['kind'], by: WorkDimension) {
	if (by === 'task')
		return 'min(task_key) AS dim, min(task_title) AS title';

	if (by === 'model')
		return `CASE WHEN min(model_id) = max(model_id) THEN min(model_id)
		             WHEN max(model_id) IS NOT NULL THEN 'mixed' END AS dim,
		        NULL::text AS title`;

	return `min(${version_column[kind]})::text AS dim, NULL::text AS title`;
}

const iso = (value: string) =>
	`to_char(${value} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`;

/**
 * A scope's metrics since a time, split by the version, the model or
 * the task of each piece of work. Versions and models come latest
 * first; tasks, the most often asked first. Empty for a workspace's work
 * by version: it has no one definition to have versions of.
 */
export function read_work_breakdown(
	db: Db,
	workspace_id: string,
	scope: WorkScope,
	by: WorkDimension,
	since: Date,
	limit: number,
) {
	if (by === 'version' && !version_column[scope.kind])
		return Promise.resolve([]);

	const order =
		by === 'task'
			? 'started DESC, max(u.started_at) DESC'
			: 'max(u.started_at) DESC';

	return db.with_workspace(workspace_id, async (client) => {
		const { rows } = await client.query<WorkGroup>(
			`SELECT u.dim AS key, min(u.title) AS title,
			        ${iso('min(u.started_at)')} AS first_started_at,
			        ${iso('max(u.started_at)')} AS last_started_at,
			        ${measures}
			 FROM (${work_units(scoped(scope.kind, '', '$2'), {
					unit: unit_of(scope.kind),
					extra: dimension_of(scope.kind, by),
				})}) u
			 GROUP BY u.dim
			 ORDER BY ${order}
			 LIMIT $3`,
			[since, 'id' in scope ? scope.id : null, limit],
		);

		return rows;
	});
}

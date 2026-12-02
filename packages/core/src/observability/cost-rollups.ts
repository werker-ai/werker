import {
	read_cost_detail,
	read_cost_rows,
	read_room_metrics,
	type Db,
} from '@werkerai/db';
import {
	cost_work_limit,
	type CostDetail,
	type CostKind,
	type CostRows,
	type ObservabilityRange,
} from '@werkerai/domain';
import { is_id } from '../ids.ts';
import { range_start } from './observability.ts';

/**
 * What the workspace's work over a range cost: a row per workflow and
 * per factory, the most costly first, then a row per agent. Read from
 * each run's stored totals, so every cost is as it was priced when
 * its run ended. A workflow's or factory's row covers its pieces of
 * work; an agent's row is its model spend in every run it took part
 * in, with sandbox time and service calls only for a run of its own,
 * so an agent's spend is also in the row of the workflow or factory.
 */
export async function get_cost_rows(
	db: Db,
	workspace_id: string,
	range: ObservabilityRange,
): Promise<CostRows> {
	const { workflows, factories, agents, total } =
		await read_cost_rows(db, workspace_id, range_start(range));

	const by_cost = (a: { total: number }, b: { total: number }) =>
		b.total - a.total;

	return {
		rows: [
			...[...workflows, ...factories].sort(by_cost),
			...[...agents].sort(by_cost),
		],
		total,
	};
}

/**
 * What one row of the costs holds, read when it is opened: its latest
 * pieces of work, its model spend per agent (a workflow or factory)
 * and its rooms (a factory). Empty for an ID that is not one.
 */
export async function get_cost_detail(
	db: Db,
	workspace_id: string,
	row: { kind: CostKind; id: string },
	range: ObservabilityRange,
): Promise<CostDetail> {
	if (!is_id(row.id)) return { rooms: [], agents: [], work: [] };
	const since = range_start(range);

	const [detail, rooms] = await Promise.all([
		read_cost_detail(db, workspace_id, row, since, cost_work_limit),
		row.kind === 'factory'
			? read_room_metrics(db, workspace_id, row.id, since)
			: [],
	]);

	return { ...detail, rooms };
}

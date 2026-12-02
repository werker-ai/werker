import {
	no_work,
	read_room_metrics,
	read_work_breakdown,
	read_work_metrics,
	type Db,
} from '@werkerai/db';
import {
	observability_ranges,
	work_group_limit,
	type ObservabilityRange,
	type RoomMetrics,
	type WorkDimension,
	type WorkGroup,
	type WorkScope,
	type WorkSummary,
} from '@werkerai/domain';
import { work_figures } from '@werkerai/rules';
import { is_id } from '../ids.ts';
import { range_start } from './observability.ts';

/**
 * When the period before a range starts: as long again before `start`,
 * so the two periods are exactly the same length.
 */
function previous_start(range: ObservabilityRange, start: Date) {
	const days =
		observability_ranges.find((option) => option.key === range)
			?.days ?? 7;

	return new Date(start.valueOf() - days * 86_400_000);
}

/**
 * The five metrics per piece of work for the workspace, or for one
 * workflow, agent, factory or room, over a range, with how each moved
 * from the equal period before it. An ID that is not one reads as no
 * work.
 */
export async function get_work_metrics(
	db: Db,
	workspace_id: string,
	scope: WorkScope,
	range: ObservabilityRange,
): Promise<WorkSummary> {
	// Read the clock once: two readings would make the periods differ.
	const start = range_start(range);

	const periods =
		'id' in scope && !is_id(scope.id)
			? { current: no_work, previous: no_work }
			: await read_work_metrics(
					db,
					workspace_id,
					scope,
					previous_start(range, start),
					start,
				);

	const pair = { range, ...periods };

	return { ...pair, ...work_figures(pair) };
}

/**
 * A factory's rooms over the requests sent in them in a range, the
 * most costly first.
 */
export function get_room_metrics(
	db: Db,
	workspace_id: string,
	factory_id: string,
	range: ObservabilityRange,
): Promise<RoomMetrics[]> {
	if (!is_id(factory_id)) return Promise.resolve([]);

	return read_room_metrics(
		db,
		workspace_id,
		factory_id,
		range_start(range),
	);
}

/**
 * A scope's metrics over a range, split by what its work can be
 * compared across: the saved version of its workflow, agent or factory
 * when the work began, the model, or the task (the same thing asked
 * again). At most `work_group_limit` groups. Empty for an ID that is
 * not one, and for the workspace's work by version.
 */
export function get_work_breakdown(
	db: Db,
	workspace_id: string,
	scope: WorkScope,
	by: WorkDimension,
	range: ObservabilityRange,
): Promise<WorkGroup[]> {
	if ('id' in scope && !is_id(scope.id)) return Promise.resolve([]);

	return read_work_breakdown(
		db,
		workspace_id,
		scope,
		by,
		range_start(range),
		work_group_limit,
	);
}

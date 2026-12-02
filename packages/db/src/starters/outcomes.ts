import type { Factory } from '@werkerai/domain';
import type { Db } from '../client/client.ts';
import { factory_select } from '../factories/factories.ts';
import { work_units } from '../totals/metrics.ts';

/** What the factories linked to one starter came to, over all their requests. */
export type StarterWork = {
	starter_id: string;
	/** Factories whose `starter_id` is this starter. */
	factories: number;
	/** Requests that ended: done, failed or stopped. */
	finished: number;
	done: number;
	/** Median cost of an ended request; null when none ended. */
	cost_typical: number | null;
	/** False when an ended request's sandbox time or service calls had no price. */
	complete: boolean;
};

/**
 * Each starter's linked factories and their requests, as
 * `read_work_metrics` counts a factory's: one piece of work per
 * request, over all time. Only starters with a linked factory; one
 * starter when `starter_id` is given.
 */
export function read_starter_work(
	db: Db,
	workspace_id: string,
	starter_id: string | null = null,
): Promise<StarterWork[]> {
	const linked = `SELECT id FROM factories
		WHERE starter_id IS NOT NULL AND ($1::uuid IS NULL OR starter_id = $1)`;

	return db.with_workspace(workspace_id, async (client) => {
		const { rows } = await client.query<StarterWork>(
			`SELECT f.starter_id::text AS starter_id,
			        count(DISTINCT f.id)::int AS factories,
			        count(u.work_id) FILTER (WHERE u.finished)::int AS finished,
			        count(u.work_id) FILTER (WHERE u.finished AND u.done)::int AS done,
			        (percentile_cont(0.5) WITHIN GROUP (ORDER BY u.cost)
			          FILTER (WHERE u.finished))::float AS cost_typical,
			        coalesce(bool_and(u.complete) FILTER (WHERE u.finished), true)
			          AS complete
			 FROM factories f
			 LEFT JOIN (${work_units(`factory_id IN (${linked})`)}) u
			   ON u.factory_id = f.id::text
			 WHERE f.id IN (${linked})
			 GROUP BY f.starter_id`,
			[starter_id],
		);

		return rows;
	});
}

/**
 * The factories linked to a starter, or to any starter when
 * `starter_id` is null, oldest first, with their teams as
 * `get_factory` reads them.
 */
export function list_starter_factories(
	db: Db,
	workspace_id: string,
	starter_id: string | null = null,
): Promise<Factory[]> {
	return db.with_workspace(workspace_id, async (client) => {
		const { rows } = await client.query<Factory>(
			`${factory_select}
			 WHERE f.starter_id IS NOT NULL AND ($1::uuid IS NULL OR f.starter_id = $1)
			 ORDER BY f.created_at, f.id`,
			[starter_id],
		);

		return rows;
	});
}

/**
 * Requests each factory has finished, over all time, as
 * `read_work_metrics` counts them: one per request. A factory with
 * none has no row.
 */
export function read_factory_requests(
	db: Db,
	workspace_id: string,
): Promise<{ factory_id: string; finished: number }[]> {
	return db.with_workspace(workspace_id, async (client) => {
		const { rows } = await client.query<{
			factory_id: string;
			finished: number;
		}>(
			`SELECT u.factory_id,
			        count(u.work_id) FILTER (WHERE u.finished)::int AS finished
			 FROM (${work_units('factory_id IS NOT NULL')}) u
			 GROUP BY u.factory_id`,
		);

		return rows;
	});
}

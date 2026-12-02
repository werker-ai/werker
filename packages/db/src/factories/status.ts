import type {
	FactoryActiveTurn,
	FactoryOpenAsk,
	FactoryRoomState,
	FactoryStatus,
} from '@werkerai/domain';
import type { Db, Queryable } from '../client/client.ts';
import {
	active_statuses as active,
	working_statuses,
} from '../statuses.ts';

/** What a run `t` of `run_totals` cost, every part counted. */
const run_cost = `t.model_cost + coalesce(t.sandbox_cost, 0) + coalesce(t.service_cost, 0)`;

/** Turns of the factory `$1` that are queued, running or waiting. */
async function active_turns(client: Queryable, factory_id: string) {
	const { rows } = await client.query<FactoryActiveTurn>(
		`SELECT t.run_id, t.agent_id, t.thread_id, th.subject, r.status, t.listening,
		        r.queued_at::text, r.started_at::text, r.pause->>'needs' AS needs, r.resumes,
		        jsonb_build_object('author_agent_id', m.author_agent_id,
		          'excerpt', left(m.content, 200)) AS answering
		 FROM factory_turns t
		 JOIN runs r ON r.id = t.run_id
		 JOIN factory_threads th ON th.id = t.thread_id
		 JOIN factory_messages m ON m.id = t.message_id
		 WHERE t.factory_id = $1 AND r.status IN ${active}
		 ORDER BY r.queued_at, t.run_id`,
		[factory_id],
	);

	return rows;
}

/**
 * What members asked that still has replies to come: the members asked
 * whose turns are queued, running or waiting. An ask whose follow-up
 * was queued, or that a stop ended, waits for nothing.
 */
async function open_asks(client: Queryable, factory_id: string) {
	const { rows } = await client.query<FactoryOpenAsk>(
		`SELECT * FROM (
		   SELECT t.agent_id, t.thread_id,
		          ARRAY(SELECT DISTINCT at.agent_id::text FROM factory_turns at
		                JOIN runs ar ON ar.id = at.run_id
		                WHERE at.parent_run_id = k.run_id AND ar.status IN ${active}) AS waiting_on
		   FROM factory_asks k JOIN factory_turns t ON t.run_id = k.run_id
		   WHERE t.factory_id = $1 AND k.message_id IS NOT NULL
		     AND k.followup_run_id IS NULL AND k.stopped_at IS NULL
		 ) asks WHERE cardinality(waiting_on) > 0`,
		[factory_id],
	);

	return rows;
}

/**
 * Each room of the factory `$1`: whether it is working, how many of its
 * turns wait for the user, and its latest message from or to the user.
 * A member's message is to the user when it addresses nobody and the
 * first turn of its member's chain (follow-ups continue a turn)
 * answered the user's message: the fold rule of
 * `apps/app/src/lib/factory/fold.ts`, in SQL.
 */
async function room_states(client: Queryable, factory_id: string) {
	const { rows } = await client.query<FactoryRoomState>(
		`WITH RECURSIVE chain (run_id, root) AS (
		   SELECT run_id, run_id FROM factory_turns
		   WHERE factory_id = $1 AND continues_run_id IS NULL
		   UNION ALL
		   SELECT t.run_id, c.root FROM factory_turns t
		   JOIN chain c ON t.continues_run_id = c.run_id
		 ), shown AS (
		   SELECT DISTINCT ON (m.thread_id) m.thread_id,
		          jsonb_build_object('author_agent_id', m.author_agent_id,
		            'excerpt', left(m.content, 200), 'created_at', m.created_at) AS last
		   FROM factory_messages m
		   LEFT JOIN chain c ON c.run_id = m.run_id
		   LEFT JOIN factory_turns rt ON rt.run_id = c.root
		   LEFT JOIN factory_messages rm ON rm.id = rt.message_id
		   WHERE m.factory_id = $1
		     AND (m.author = 'user'
		          OR (cardinality(m.recipients) = 0 AND coalesce(rm.author, 'user') = 'user'))
		   ORDER BY m.thread_id, m.created_at DESC, m.id DESC
		 )
		 SELECT th.id AS thread_id,
		        EXISTS (SELECT 1 FROM factory_turns t JOIN runs r ON r.id = t.run_id
		                WHERE t.thread_id = th.id AND r.status IN ${working_statuses}) AS working,
		        (SELECT count(*) FROM factory_turns t JOIN runs r ON r.id = t.run_id
		         WHERE t.thread_id = th.id AND r.status = 'needs_input')::int AS waiting,
		        s.last
		 FROM factory_threads th LEFT JOIN shown s ON s.thread_id = th.id
		 WHERE th.factory_id = $1
		 ORDER BY th.created_at, th.id`,
		[factory_id],
	);

	return rows;
}

/** What the factory's runs cost since a time, from `run_totals`. */
async function cost_since(
	client: Queryable,
	factory_id: string,
	since: Date,
) {
	const { rows } = await client.query<{
		cost: number;
		complete: boolean;
	}>(
		`SELECT coalesce(sum(${run_cost}), 0)::float AS cost,
		        coalesce(bool_and(t.sandbox_cost IS NOT NULL AND t.service_cost IS NOT NULL), true) AS complete
		 FROM observability.run_totals t WHERE t.factory_id = $1 AND t.work_started_at >= $2`,
		[factory_id, since],
	);

	return rows[0] ?? { cost: 0, complete: true };
}

/**
 * What a factory's team is doing now: its turns at work, what members
 * wait for, where each room stands, what its work cost since `since`
 * (as /observability counts it: work that began since then) and its
 * project.
 */
export function read_factory_status(
	db: Db,
	workspace_id: string,
	factory_id: string,
	since: Date,
): Promise<FactoryStatus> {
	return db.with_workspace(workspace_id, async (client) => {
		const turns = await active_turns(client, factory_id);
		const asks = await open_asks(client, factory_id);
		const rooms = await room_states(client, factory_id);
		const spent = await cost_since(client, factory_id, since);

		const project = await client.query<
			NonNullable<FactoryStatus['project']>
		>(
			`SELECT id, name, head, updated_at::text FROM projects WHERE factory_id = $1`,
			[factory_id],
		);

		return {
			turns,
			asks,
			rooms,
			cost: spent.cost,
			cost_complete: spent.complete,
			project: project.rows[0] ?? null,
		};
	});
}

/** What a room's runs cost in all, from `run_totals`. */
export function read_room_cost(
	db: Db,
	workspace_id: string,
	thread_id: string,
) {
	return db.with_workspace(workspace_id, async (client) => {
		const { rows } = await client.query<{
			cost: number;
			complete: boolean;
		}>(
			`SELECT coalesce(sum(${run_cost}), 0)::float AS cost,
			        coalesce(bool_and(t.sandbox_cost IS NOT NULL AND t.service_cost IS NOT NULL), true) AS complete
			 FROM observability.run_totals t WHERE t.thread_id = $1`,
			[thread_id],
		);

		return rows[0] ?? { cost: 0, complete: true };
	});
}

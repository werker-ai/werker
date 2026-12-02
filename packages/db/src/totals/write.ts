import type {
	RunInterventions,
	RunStatus,
	SandboxUsage,
	ServiceCalls,
	TokenTotals,
} from '@werkerai/domain';
import type { Db } from '../client/client.ts';
import {
	sandbox_usage,
	service_calls,
} from '../observability/spend.ts';
import { interventions } from '../runs/interventions.ts';

/** Turns, tokens and model spend of one agent in one run. */
export type AgentSpend = TokenTotals & {
	/** The step's agent, else the run's or its factory member's. */
	readonly agent_id: string | null;
	readonly turns: number;
	readonly model_cost: number;
	/** Time in model turns and top-level tool calls. */
	readonly work_ms: number;
};

/** What a run's work can be compared across. */
export type WorkComparison = {
	/** The model the run was given. */
	readonly model_id: string | null;
	/**
	 * The saved version of its workflow, agent and factory when the
	 * work began; null from before versions were kept, or with none.
	 */
	readonly workflow_version: number | null;
	readonly agent_version: number | null;
	readonly factory_version: number | null;
	/**
	 * What was asked, a request's message or the run's instructions: a
	 * hash with case and spacing evened out, and the first line.
	 */
	readonly task_key: string;
	readonly task_title: string;
};

/** What a run's totals are worked out from. */
export type RunTotalsSource = WorkComparison & {
	readonly status: RunStatus;
	readonly workflow_id: string | null;
	readonly agent_id: string | null;
	readonly factory_id: string | null;
	readonly thread_id: string | null;
	/** The request a factory turn belongs to, else the run. */
	readonly work_id: string;
	readonly work_started_at: Date;
	readonly finished_at: Date | null;
	/** Ended, or last queued, over an hour ago. */
	readonly ended_long_ago: boolean;
	/** Whether its stored totals are final; null with none stored. */
	readonly stored_final: boolean | null;
	/** The failed run this one runs again, when it does. */
	readonly rerun_of: string | null;
	readonly agents: readonly AgentSpend[];
	/** The model total from `run_usage`, the authoritative figure. */
	readonly usage: { readonly cost: number; readonly tokens: number };
	readonly sandboxes: readonly SandboxUsage[];
	readonly services: readonly ServiceCalls[];
	readonly interventions: RunInterventions;
};

type RunRow = Pick<
	RunTotalsSource,
	| keyof WorkComparison
	| 'status'
	| 'workflow_id'
	| 'agent_id'
	| 'factory_id'
	| 'thread_id'
	| 'work_id'
	| 'work_started_at'
	| 'finished_at'
	| 'ended_long_ago'
	| 'stored_final'
>;

/**
 * The latest saved version of a definition when the work began: a
 * request's when it was sent, a run's when it was queued.
 */
const version_of = (type: string, id: string) =>
	`(SELECT max(v.version) FROM definition_versions v
	  WHERE v.entity_type = '${type}' AND v.entity_id = (${id})::text
	    AND v.created_at <= coalesce(m.created_at, r.queued_at))`;

/** What was asked: the request's message, else the run's instructions. */
const asked = 'btrim(coalesce(m.content, r.instructions))';

/** One run, with what it belongs to and what it is compared across. */
const run_row = `SELECT r.status, r.workflow_id::text AS workflow_id,
	        coalesce(ft.agent_id, r.agent_id)::text AS agent_id,
	        coalesce(ft.factory_id, sc.factory_id)::text AS factory_id,
	        ft.thread_id::text AS thread_id,
	        coalesce(ft.wave_id, r.id)::text AS work_id,
	        coalesce(m.created_at, r.started_at, r.queued_at)
	          AS work_started_at,
	        r.finished_at,
	        coalesce(r.finished_at, r.queued_at)
	          < now() - interval '1 hour' AS ended_long_ago,
	        t.final AS stored_final,
	        r.model_id,
	        ${version_of('workflow', 'r.workflow_id')}
	          AS workflow_version,
	        ${version_of('agent', 'coalesce(ft.agent_id, r.agent_id)')}
	          AS agent_version,
	        ${version_of('factory', 'coalesce(ft.factory_id, sc.factory_id)')}
	          AS factory_version,
	        md5(lower(regexp_replace(${asked}, '\\s+', ' ', 'g')))
	          AS task_key,
	        left(split_part(${asked}, E'\\n', 1), 120) AS task_title
	 FROM runs r
	 LEFT JOIN factory_turns ft ON ft.run_id = r.id
	 -- A change to a factory's team by asking is its factory's work.
	 LEFT JOIN starter_changes sc ON sc.run_id = r.id
	 LEFT JOIN factory_messages m ON m.id = ft.wave_id
	 LEFT JOIN observability.run_totals t ON t.run_id = r.id
	 WHERE r.id = $1`;

/**
 * A run's spans added up per agent: the step's agent, else the run's
 * or its factory member's.
 */
const agent_spend = `SELECT coalesce(
	          r.workflow->'steps'->(s.step_position)->'agent'->>'id',
	          ft.agent_id::text, r.agent_id::text) AS agent_id,
	        count(*) FILTER (WHERE s.kind = 'turn')::int AS turns,
	        coalesce(sum(s.cost_usd), 0)::float AS model_cost,
	        coalesce(sum(s.input_tokens), 0)::float AS input_tokens,
	        coalesce(sum(s.output_tokens), 0)::float AS output_tokens,
	        coalesce(sum(s.cache_read_tokens), 0)::float
	          AS cache_read_tokens,
	        coalesce(sum(s.cache_write_tokens), 0)::float
	          AS cache_write_tokens,
	        coalesce(sum(s.duration_ms) FILTER (
	          WHERE s.kind = 'turn' OR s.parent_tool_call_id IS NULL
	        ), 0)::float AS work_ms
	 FROM observability.run_spans s
	 JOIN runs r ON r.id = s.run_id
	 LEFT JOIN factory_turns ft ON ft.run_id = r.id
	 WHERE s.run_id = $1
	 GROUP BY 1`;

/**
 * Everything a run's totals are worked out from, read in one
 * transaction. Null for a run that is not the workspace's.
 */
export function read_run_totals_source(
	db: Db,
	workspace_id: string,
	run_id: string,
): Promise<RunTotalsSource | null> {
	return db.with_workspace(workspace_id, async (client) => {
		const run = (await client.query<RunRow>(run_row, [run_id]))
			.rows[0];

		if (!run) return null;

		const agents = await client.query<AgentSpend>(agent_spend, [
			run_id,
		]);

		const usage = await client.query<{
			cost: number;
			tokens: number;
		}>(
			`SELECT coalesce(sum(cost), 0)::float AS cost,
			        coalesce(sum(input_tokens + output_tokens), 0)::float AS tokens
			 FROM observability.run_usage WHERE run_id = $1`,
			[run_id],
		);

		const rerun = await client.query<{ rerun_of: string }>(
			`SELECT e.data->>'rerun_of' AS rerun_of
			 FROM audit_events e
			 JOIN audit_event_entities x
			   ON x.event_id = e.id AND x.entity_type = 'run'
			  AND x.entity_role = 'primary'
			 WHERE x.entity_id = $1 AND e.action = 'run.queued'
			   AND e.data->>'rerun_status' = 'failed'
			 LIMIT 1`,
			[run_id],
		);

		const [stepped_in] = await interventions(client, run_id);

		return {
			...run,
			rerun_of: rerun.rows[0]?.rerun_of ?? null,
			agents: agents.rows,
			usage: usage.rows[0] ?? { cost: 0, tokens: 0 },
			sandboxes: await sandbox_usage(client, run_id),
			services: await service_calls(client, run_id),
			interventions: {
				answers: stepped_in?.answers ?? 0,
				stops: stepped_in?.stops ?? 0,
				reruns: stepped_in?.reruns ?? 0,
			},
		};
	});
}

/** One run's totals, as stored. */
export type RunTotals = TokenTotals &
	WorkComparison & {
		readonly run_id: string;
		readonly work_id: string;
		readonly work_started_at: Date;
		readonly workflow_id: string | null;
		readonly agent_id: string | null;
		readonly factory_id: string | null;
		readonly thread_id: string | null;
		readonly status: RunStatus;
		/** Ended with its sandbox stopped: its costs no longer change. */
		readonly final: boolean;
		readonly finished_at: Date | null;
		readonly turns: number;
		readonly work_ms: number;
		readonly model_cost: number;
		readonly sandbox_seconds: number;
		/** Null: sandbox time with no price set. */
		readonly sandbox_cost: number | null;
		readonly service_calls: number;
		/** Null: calls to a service with no price set. */
		readonly service_cost: number | null;
		readonly interventions: number;
	};

const columns = [
	'run_id',
	'work_id',
	'work_started_at',
	'workflow_id',
	'agent_id',
	'factory_id',
	'thread_id',
	'status',
	'final',
	'finished_at',
	'turns',
	'work_ms',
	'model_cost',
	'sandbox_seconds',
	'sandbox_cost',
	'service_calls',
	'service_cost',
	'interventions',
	'input_tokens',
	'output_tokens',
	'cache_read_tokens',
	'cache_write_tokens',
	'model_id',
	'workflow_version',
	'agent_version',
	'factory_version',
	'task_key',
	'task_title',
] as const satisfies readonly (keyof RunTotals)[];

const placeholders = columns
	.map((_, index) => `$${index + 2}`)
	.join(', ');

const replaced = columns
	.flatMap((column) =>
		column === 'run_id' ? [] : [`${column} = EXCLUDED.${column}`],
	)
	.join(', ');

/**
 * Stores a run's totals and its spend per agent, replacing what was
 * stored. Not for a row that is already final: see
 * `write_run_interventions`.
 */
export function write_run_totals(
	db: Db,
	workspace_id: string,
	totals: RunTotals,
	agents: readonly AgentSpend[],
) {
	return db.with_workspace(workspace_id, async (client) => {
		await client.query(
			`INSERT INTO observability.run_totals (workspace_id, ${columns.join(', ')})
			 VALUES ($1, ${placeholders})
			 ON CONFLICT (run_id) DO UPDATE SET ${replaced}, updated_at = now()`,
			[workspace_id, ...columns.map((column) => totals[column])],
		);
		await client.query(
			'DELETE FROM observability.run_agent_totals WHERE run_id = $1',
			[totals.run_id],
		);

		const spent = agents.filter((agent) => agent.agent_id !== null);

		if (!spent.length) return;
		await client.query(
			`INSERT INTO observability.run_agent_totals (run_id, workspace_id, agent_id, turns,
			   model_cost, input_tokens, output_tokens, cache_read_tokens,
			   cache_write_tokens)
			 SELECT $1, $2, a.agent_id, a.turns, a.model_cost, a.input_tokens,
			        a.output_tokens, a.cache_read_tokens, a.cache_write_tokens
			 FROM jsonb_to_recordset($3::jsonb) AS a (
			   agent_id uuid, turns integer, model_cost numeric,
			   input_tokens bigint, output_tokens bigint,
			   cache_read_tokens bigint, cache_write_tokens bigint)`,
			[totals.run_id, workspace_id, JSON.stringify(spent)],
		);
	});
}

/**
 * Updates only how often a person stepped in: all that changes on a
 * final row, whose costs stay as they were priced.
 */
export async function write_run_interventions(
	db: Db,
	workspace_id: string,
	run_id: string,
	count: number,
) {
	await db.with_workspace(workspace_id, (client) =>
		client.query(
			`UPDATE observability.run_totals SET interventions = $2, updated_at = now()
			 WHERE run_id = $1 AND interventions <> $2`,
			[run_id, count],
		),
	);
}

/** Runs whose totals have still to be written, oldest first. */
export async function runs_needing_totals(db: Db, most: number) {
	const { rows } = await db.query<{
		run_id: string;
		run_workspace_id: string;
	}>('SELECT run_id, run_workspace_id FROM runs_needing_totals($1)', [
		most,
	]);

	return rows.map((row) => ({
		run_id: row.run_id,
		workspace_id: row.run_workspace_id,
	}));
}

import type {
	DecisionRun,
	ListQuery,
	PlanReport,
	RunDetail,
	RunEvent,
	RunOutcome,
	RunSummary,
	WorkflowInput,
} from '@werkerai/domain';
import type { Db } from '../client/client.ts';
import { read_list_page } from '../list-page.ts';
import { is_starter_change_run } from '../starters/changes.ts';

// What every list and detail of runs selects (RunSummary).
const run_summary_columns = `r.id, r.status, r.outcome, r.instructions, r.attempts,
	r.queued_at::text, r.started_at::text, r.finished_at::text,
	(r.generate AND r.workflow IS NULL) AS is_generating,
	(r.agent_id IS NULL AND (r.workflow IS NOT NULL OR r.generate)) AS is_workflow,
	${is_starter_change_run('r')} AS is_starter_change,
	(SELECT ft.thread_id::text FROM factory_turns ft WHERE ft.run_id = r.id) AS thread_id,
	r.workflow_id, w.name AS workflow_name, r.agent_id, a.name AS agent_name,
	coalesce(jsonb_array_length(r.workflow->'steps'), 0) AS steps_total,
	(SELECT count(DISTINCT s.position)::int FROM run_steps s
	 WHERE s.run_id = r.id AND s.status = 'done') AS steps_done,
	(SELECT coalesce(sum(CASE
	          WHEN jsonb_typeof(s.account->'worked_around') = 'array'
	          THEN jsonb_array_length(s.account->'worked_around') END), 0)::int
	 FROM run_steps s
	 WHERE s.run_id = r.id AND s.status = 'done') AS worked_around`;

export function list_runs(db: Db, workspace_id: string) {
	return db.with_workspace(workspace_id, async (client) => {
		const { rows } = await client.query<RunSummary>(
			`SELECT ${run_summary_columns}
			 FROM runs r LEFT JOIN workflows w ON w.id = r.workflow_id
			 LEFT JOIN agents a ON a.id = r.agent_id
			 WHERE r.archived_at IS NULL
			 ORDER BY r.queued_at DESC LIMIT 50`,
		);

		return rows;
	});
}

// What a run executes, as the kinds a list of runs filters by.
const run_kind = `CASE
	WHEN r.generate AND r.workflow IS NULL THEN 'planning'
	WHEN r.agent_id IS NULL AND (r.workflow IS NOT NULL OR r.generate)
	THEN 'workflow' ELSE 'agent' END`;

/**
 * One page of the workspace's runs that are not archived, newest first
 * unless sorted. The search looks in a run's instructions, the name of
 * its agent or workflow, its status and its ID.
 */
export function list_runs_page(
	db: Db,
	workspace_id: string,
	query: ListQuery,
) {
	return db.with_workspace(workspace_id, (client) =>
		read_list_page<RunSummary>(
			client,
			{
				select: run_summary_columns,
				from: `runs r LEFT JOIN workflows w ON w.id = r.workflow_id
				       LEFT JOIN agents a ON a.id = r.agent_id`,
				where: 'r.archived_at IS NULL',
				search: [
					'r.instructions',
					'w.name',
					'a.name',
					'r.status',
					'r.id::text',
				],
				filters: {
					kind: run_kind,
					status: 'r.status',
					outcome: 'r.outcome',
				},
				sorts: {
					kind: run_kind,
					status: 'r.status',
					duration: 'coalesce(r.finished_at, now()) - r.started_at',
					attempts: 'r.attempts',
					queued: 'r.queued_at',
				},
				order: 'r.queued_at DESC, r.id',
			},
			query,
		),
	);
}

/** All waiting runs, including those older than the recent-runs limit. */
export function list_decisions(db: Db, workspace_id: string) {
	return db.with_workspace(workspace_id, async (client) => {
		const { rows } = await client.query<DecisionRun>(
			`SELECT ${run_summary_columns}, r.model_id, r.result, r.error,
			        r.pause->>'needs' AS needs, r.archived_at::text,
			        r.pause->'questions' AS questions,
			        r.pause->'setup' AS setup,
			        r.pause->'shaping' AS shaping, r.pause->'offers' AS offers, r.resumes,
			        t.factory_id, t.thread_id, asked.content AS request
			 FROM runs r
			 LEFT JOIN factory_turns t ON t.run_id = r.id
			 LEFT JOIN factory_messages asked ON asked.id = t.message_id
			 LEFT JOIN workflows w ON w.id = r.workflow_id
			 LEFT JOIN agents a ON a.id = r.agent_id
			 WHERE r.status = 'needs_input' ORDER BY r.queued_at DESC`,
		);

		return rows;
	});
}

export function get_run(
	db: Db,
	workspace_id: string,
	run_id: string,
) {
	return db.with_workspace(workspace_id, async (client) => {
		const { rows } = await client.query<RunDetail>(
			`SELECT ${run_summary_columns}, r.model_id,
			        r.result, r.error, r.pause->>'needs' AS needs,
			        r.archived_at::text, r.shape, r.picks,
			        r.pause->'questions' AS questions,
			        r.pause->'setup' AS setup,
			        r.pause->'shaping' AS shaping, r.pause->'offers' AS offers, r.resumes
			 FROM runs r LEFT JOIN workflows w ON w.id = r.workflow_id
			 LEFT JOIN agents a ON a.id = r.agent_id
			 WHERE r.id = $1`,
			[run_id],
		);

		return rows[0];
	});
}

/** Events after `after`, plus the run's current outcome. */
export function read_run_events(
	db: Db,
	workspace_id: string,
	run_id: string,
	after: number,
) {
	return db.with_workspace(workspace_id, async (client) => {
		// The id is a bigint, which pg reads as text: a number past 2^31
		// does not fit an int.
		const events = await client.query<
			Omit<RunEvent, 'id'> & { id: string }
		>(
			`SELECT id, at::text, kind, text, data FROM run_events
			 WHERE run_id = $1 AND id > $2 AND kind <> 'step-live' ORDER BY id`,
			[run_id, after],
		);

		const run = await client.query<RunOutcome>(
			`SELECT status, result, error, pause->>'needs' AS needs,
			        pause->'questions' AS questions,
			        pause->'setup' AS setup,
			        pause->'shaping' AS shaping, pause->'offers' AS offers, resumes,
			        started_at::text, finished_at::text
			 FROM runs WHERE id = $1`,
			[run_id],
		);

		return {
			events: events.rows.map((event): RunEvent => ({
				...event,
				id: Number(event.id),
			})),
			run: run.rows[0],
		};
	});
}

export function load_run_workflow(
	db: Db,
	workspace_id: string,
	run_id: string,
) {
	return db.with_workspace(workspace_id, async (client) => {
		const { rows } = await client.query<{
			workflow: WorkflowInput | null;
		}>('SELECT workflow FROM runs WHERE id = $1', [run_id]);

		return rows[0]?.workflow ?? null;
	});
}

/** A generated run's plan and the saved item it belongs to. */
export function load_run_plan(
	db: Db,
	workspace_id: string,
	run_id: string,
) {
	return db.with_workspace(workspace_id, async (client) => {
		const { rows } = await client.query<{
			plan: PlanReport | null;
			workflow_id: string | null;
			agent_id: string | null;
		}>('SELECT plan, workflow_id, agent_id FROM runs WHERE id = $1', [
			run_id,
		]);

		const run = rows[0];

		if (!run?.plan) return null;

		if (run.workflow_id)
			return {
				plan: run.plan,
				saved: { workflow_id: run.workflow_id },
			};

		if (run.agent_id)
			return { plan: run.plan, saved: { agent_id: run.agent_id } };

		return null;
	});
}

/** Whether a run is queued, running or waiting for input in its workspace. */
export function run_is_live(
	db: Db,
	workspace_id: string,
	run_id: string,
) {
	return db.with_workspace(workspace_id, async (client) => {
		const { rows } = await client.query<{ status: string }>(
			'SELECT status FROM runs WHERE id = $1',
			[run_id],
		);

		const status = rows[0]?.status;

		// A run waiting for input keeps its sandbox: its files are the
		// work so far.
		return (
			status === 'queued' ||
			status === 'running' ||
			status === 'needs_input'
		);
	});
}

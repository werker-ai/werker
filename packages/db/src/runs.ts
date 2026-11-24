import type {
	InstanceSettings,
	InstanceSettingsView,
	ListQuery,
	PlanReport,
	RunDetail,
	RunEvent,
	RunEventData,
	RunOutcome,
	RunPause,
	RunSummary,
	WorkflowInput,
} from '@werkerai/domain';
import type { Db } from './client.ts';
import {
	commit_factory_ask,
	notify_factory_turn,
	settle_factory_turn,
} from './factory-rooms.ts';
import { read_list_page } from './list-page.ts';

/** Channel a trigger notifies when a run is queued. */
export const runs_queued_channel = 'runs_queued';

/** Wakes workers to abort execution and clean up waiting sandboxes. */
export const runs_cancelled_channel = 'runs_cancelled';

/** Channel notified with a run ID on each event or status change. */
export const run_events_channel = 'run_events';

/**
 * Channel notified with a tenant ID when one of its runs is queued,
 * changes status, gets its agent or workflow, or reports a step.
 */
export const tenant_runs_channel = 'tenant_runs';

// What every list and detail of runs selects (RunSummary).
const run_summary_columns = `r.id, r.status, r.instructions, r.attempts,
	r.queued_at::text, r.started_at::text, r.finished_at::text,
	(r.generate AND r.workflow IS NULL) AS is_generating,
	(r.agent_id IS NULL AND (r.workflow IS NOT NULL OR r.generate)) AS is_workflow,
	r.workflow_id, w.name AS workflow_name, r.agent_id, a.name AS agent_name,
	coalesce(jsonb_array_length(r.workflow->'steps'), 0) AS steps_total,
	(SELECT count(DISTINCT s.position)::int FROM run_steps s
	 WHERE s.run_id = r.id AND s.status = 'done') AS steps_done`;

export type ClaimedRun = {
	run_id: string;
	run_tenant_id: string;
	run_attempts: number;
};

export type RunForExecution = {
	id: string;
	agent_id: string | null;
	connection_id: string;
	model_id: string;
	instructions: string;
	workflow: WorkflowInput | null;
	generate: boolean;
	factory_run: boolean;
	/** Where it stopped for input, with the answer once given. */
	pause: RunPause | null;
	/** How many times it has been resumed after input. */
	resumes: number;
	/** The viewer's time zone when the work was described, if known. */
	time_zone: string | null;
	adapter: string;
	base_url: string | null;
	secret_id: string | null;
	/** Encrypted key; opened by the runtime with the master key. */
	sealed: string | null;
};

/**
 * Claims the next queued run, or one whose lease expired, across
 * tenants, skipping tenants at their running-runs cap (`tenant_limits`,
 * else the instance default).
 */
export async function claim_next_run(
	db: Db,
	lease: string,
): Promise<ClaimedRun | null> {
	const { rows } = await db.query<ClaimedRun>(
		'SELECT * FROM claim_next_run($1::interval)',
		[lease],
	);

	return rows[0] ?? null;
}

export function get_run_for_execution(
	db: Db,
	tenant_id: string,
	run_id: string,
) {
	return db.with_tenant(tenant_id, async (client) => {
		const { rows } = await client.query<RunForExecution>(
			`SELECT r.id, r.agent_id, r.connection_id, r.model_id, r.instructions, r.workflow, r.generate,
			        r.pause, r.resumes, r.time_zone,
			        EXISTS (SELECT 1 FROM factory_turns t WHERE t.run_id = r.id) AS factory_run,
			        c.adapter, c.base_url, c.secret_id, s.sealed
			 FROM runs r
			 JOIN connections c ON c.id = r.connection_id
			 LEFT JOIN secrets s ON s.id = c.secret_id
			 WHERE r.id = $1`,
			[run_id],
		);

		return rows[0];
	});
}

export function renew_run_lease(
	db: Db,
	tenant_id: string,
	run_id: string,
	lease: string,
	attempt: number,
) {
	return db.with_tenant(tenant_id, async (client) => {
		await client.query(
			'SELECT id FROM runs WHERE id = $1 FOR UPDATE',
			[run_id],
		);

		const updated = await client.query(
			`UPDATE runs SET lease_until = now() + $2::interval
			 WHERE id = $1 AND status = 'running' AND attempts = $3
			 AND lease_until > clock_timestamp()`,
			[run_id, lease, attempt],
		);

		return updated.rowCount === 1;
	});
}

export function finish_run(
	db: Db,
	tenant_id: string,
	run_id: string,
	outcome: {
		status: 'done' | 'failed';
		result: string | null;
		error: string | null;
	},
	attempt: number,
) {
	return db.with_tenant(tenant_id, async (client) => {
		await client.query(
			'SELECT id FROM runs WHERE id = $1 FOR UPDATE',
			[run_id],
		);

		const updated = await client.query(
			`UPDATE runs SET status = $2, result = $3, error = $4,
			        pause = NULL, finished_at = now(), lease_until = NULL
			 WHERE id = $1 AND status = 'running' AND attempts = $5
			 AND lease_until > clock_timestamp()`,
			[
				run_id,
				outcome.status,
				outcome.result,
				outcome.error?.slice(0, 2000) ?? null,
				attempt,
			],
		);

		if (updated.rowCount === 1) {
			const done = outcome.status === 'done';

			// Only an explicit report becomes a room message, never the transcript.
			await settle_factory_turn(client, tenant_id, run_id, {
				done,
				report:
					done && outcome.result?.trim() ? outcome.result : null,
			});
		}

		return updated;
	});
}

/** Stops a run until the user answers what `pause.needs` asks. */
export function pause_run(
	db: Db,
	tenant_id: string,
	run_id: string,
	pause: RunPause,
	attempt: number,
) {
	return db.with_tenant(tenant_id, async (client) => {
		await client.query(
			'SELECT id FROM runs WHERE id = $1 FOR UPDATE',
			[run_id],
		);

		const updated = await client.query(
			`UPDATE runs SET status = 'needs_input', pause = $2,
			        lease_until = NULL
			 WHERE id = $1 AND status = 'running' AND attempts = $3
			 AND lease_until > clock_timestamp()`,
			[run_id, pause, attempt],
		);

		if (updated.rowCount === 1) {
			await commit_factory_ask(client, run_id, attempt);
			await notify_factory_turn(client, run_id);
		}

		return updated;
	});
}

/** Stops a queued, running or waiting execution; keeps its history. */
export function cancel_run(
	db: Db,
	tenant_id: string,
	run_id: string,
) {
	return db.with_tenant(tenant_id, async (client) => {
		const updated = await client.query(
			`UPDATE runs SET status = 'cancelled', lease_until = NULL,
			        finished_at = now()
			 WHERE id = $1 AND status IN ('queued', 'running', 'needs_input')`,
			[run_id],
		);

		if (updated.rowCount === 1) {
			await settle_factory_turn(client, tenant_id, run_id, {
				done: false,
				report: null,
			});
		}

		return updated.rowCount === 1;
	});
}

/**
 * Archives finished runs: lists of runs leave them out, and their
 * results, spans and usage are kept. Returns the IDs it archived; a
 * run still queued, running or waiting is left alone.
 */
export function archive_runs(
	db: Db,
	tenant_id: string,
	run_ids: readonly string[],
) {
	return db.with_tenant(tenant_id, async (client) => {
		const { rows } = await client.query<{ id: string }>(
			`UPDATE runs SET archived_at = now()
			 WHERE id = ANY($1::uuid[]) AND archived_at IS NULL
			 AND status IN ('done', 'failed', 'cancelled')
			 RETURNING id`,
			[run_ids],
		);

		return rows.map((row) => row.id);
	});
}

/** Puts an archived run back in lists of runs. False when it is not archived. */
export function restore_run(
	db: Db,
	tenant_id: string,
	run_id: string,
) {
	return db.with_tenant(tenant_id, async (client) => {
		const updated = await client.query(
			`UPDATE runs SET archived_at = NULL
			 WHERE id = $1 AND archived_at IS NOT NULL`,
			[run_id],
		);

		return updated.rowCount === 1;
	});
}

/**
 * Gives a waiting run the user's answer and queues it again. False
 * when the run is not waiting for input.
 */
export function answer_run(
	db: Db,
	tenant_id: string,
	run_id: string,
	answer: string,
	resumes: number,
) {
	return db.with_tenant(tenant_id, async (client) => {
		const updated = await client.query(
			`UPDATE runs SET status = 'queued',
			        pause = pause || jsonb_build_object('answer', $2::text),
			        resumes = resumes + 1
			 WHERE id = $1 AND status = 'needs_input' AND resumes = $3`,
			[run_id, answer, resumes],
		);

		if (updated.rowCount === 1)
			await notify_factory_turn(client, run_id);

		return updated.rowCount === 1;
	});
}

export function insert_run_event(
	db: Db,
	tenant_id: string,
	run_id: string,
	kind: string,
	text: string,
	data: RunEventData | null = null,
) {
	return db.with_tenant(tenant_id, (client) =>
		client.query(
			`INSERT INTO run_events (run_id, tenant_id, kind, text, data)
			 VALUES ($1, $2, $3, $4, $5)`,
			[run_id, tenant_id, kind, text, data],
		),
	);
}

export function insert_run(
	db: Db,
	tenant_id: string,
	run: {
		connection_id: string;
		model_id: string;
		instructions: string;
		workflow: WorkflowInput | null;
		/** Generate the workflow from the instructions before running. */
		generate?: boolean;
		/** The saved workflow `workflow` is a snapshot of. */
		workflow_id?: string | null;
		agent_id?: string | null;
		/** The viewer's IANA time zone, for generated schedules. */
		time_zone?: string | null;
	},
) {
	return db.with_tenant(tenant_id, async (client) => {
		if (run.agent_id) {
			// Factory dispatch and standalone inserts serialize on this agent row.
			const member = await client.query(
				`SELECT a.id FROM agents a WHERE a.id = $1
				 AND EXISTS (SELECT 1 FROM factory_members m WHERE m.agent_id = a.id AND m.tenant_id = a.tenant_id)
				 FOR UPDATE OF a`,
				[run.agent_id],
			);

			if (member.rowCount)
				throw new TypeError(
					'Factory members must be launched from their factory.',
				);
		}

		// Saved and explicit workflows can also reference agents directly.
		const step_agents =
			run.workflow?.steps.flatMap((step) =>
				step.agent?.id ? [step.agent.id] : [],
			) ?? [];

		if (step_agents.length) {
			const members = await client.query(
				`SELECT 1 FROM factory_members WHERE tenant_id = $1 AND agent_id::text = ANY($2::text[]) LIMIT 1`,
				[tenant_id, step_agents],
			);

			if (members.rowCount)
				throw new TypeError(
					'Factory members must be launched from their factory.',
				);
		}

		const { rows } = await client.query<{ id: string }>(
			`INSERT INTO runs (tenant_id, connection_id, model_id,
			                   instructions, workflow, generate, workflow_id, agent_id,
			                   time_zone)
			 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
			[
				tenant_id,
				run.connection_id,
				run.model_id,
				run.instructions,
				run.workflow,
				run.generate ?? false,
				run.workflow_id ?? null,
				run.agent_id ?? null,
				run.time_zone ?? null,
			],
		);

		return rows[0]!.id;
	});
}

export function list_runs(db: Db, tenant_id: string) {
	return db.with_tenant(tenant_id, async (client) => {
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
 * One page of the tenant's runs that are not archived, newest first
 * unless sorted. The search looks in a run's instructions, the name of
 * its agent or workflow, its status and its ID.
 */
export function list_runs_page(
	db: Db,
	tenant_id: string,
	query: ListQuery,
) {
	return db.with_tenant(tenant_id, (client) =>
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
				filters: { kind: run_kind, status: 'r.status' },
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
export function list_decisions(db: Db, tenant_id: string) {
	return db.with_tenant(tenant_id, async (client) => {
		const { rows } = await client.query<
			RunDetail & {
				factory_id: string | null;
				thread_id: string | null;
				/** The room message a factory turn answers, not its prompt. */
				request: string | null;
			}
		>(
			`SELECT ${run_summary_columns}, r.model_id, r.result, r.error,
			        r.pause->>'needs' AS needs, r.archived_at::text,
			        r.pause->'questions' AS questions,
			        r.pause->'setup' AS setup, r.resumes,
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

export function get_run(db: Db, tenant_id: string, run_id: string) {
	return db.with_tenant(tenant_id, async (client) => {
		const { rows } = await client.query<RunDetail>(
			`SELECT ${run_summary_columns}, r.model_id,
			        r.result, r.error, r.pause->>'needs' AS needs,
			        r.archived_at::text,
			        r.pause->'questions' AS questions,
			        r.pause->'setup' AS setup, r.resumes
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
	tenant_id: string,
	run_id: string,
	after: number,
) {
	return db.with_tenant(tenant_id, async (client) => {
		const events = await client.query<RunEvent>(
			`SELECT id::int, at::text, kind, text, data FROM run_events
			 WHERE run_id = $1 AND id > $2 ORDER BY id`,
			[run_id, after],
		);

		const run = await client.query<RunOutcome>(
			`SELECT status, result, error, pause->>'needs' AS needs,
			        pause->'questions' AS questions,
			        pause->'setup' AS setup, resumes,
			        started_at::text, finished_at::text
			 FROM runs WHERE id = $1`,
			[run_id],
		);

		return { events: events.rows, run: run.rows[0] };
	});
}

export function load_run_workflow(
	db: Db,
	tenant_id: string,
	run_id: string,
) {
	return db.with_tenant(tenant_id, async (client) => {
		const { rows } = await client.query<{
			workflow: WorkflowInput | null;
		}>('SELECT workflow FROM runs WHERE id = $1', [run_id]);

		return rows[0]?.workflow ?? null;
	});
}

/** A generated run's plan and the saved item it belongs to. */
export function load_run_plan(
	db: Db,
	tenant_id: string,
	run_id: string,
) {
	return db.with_tenant(tenant_id, async (client) => {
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

export type { InstanceSettings } from '@werkerai/domain';

/** The instance's operator-set settings. */
export async function read_instance_settings(db: Db) {
	const { rows } = await db.query<InstanceSettingsView>(
		`SELECT worker_concurrency, default_tenant_run_limit, sandbox_host,
		        sandbox_adapter, sandbox_key IS NOT NULL AS sandbox_key_set,
		        sandbox_image, sandbox_memory_mb, sandbox_cpus,
		        sandbox_pids_limit, sandbox_max_running, sandbox_stop_waiting,
		        sandbox_network, sandbox_allowed_hosts,
		        json_build_object(
		          'host', sandbox_host_checked,
		          'cpus', sandbox_host_cpus,
		          'memory_mb', sandbox_host_memory_mb,
		          'checked_at', sandbox_host_checked_at,
		          'error', sandbox_host_error
		        ) AS host_check
		 FROM instance_settings`,
	);

	if (!rows[0]) throw new Error('instance_settings has no row');

	return rows[0];
}

/**
 * Changes instance settings (the web app checks the user is an
 * instance admin first). Keys left out keep their value.
 */
export async function update_instance_settings(
	db: Db,
	change: Partial<InstanceSettings> & {
		/** The sealed sandbox provider key; null removes it. */
		sandbox_key?: string | null;
	},
) {
	await db.query('SELECT update_instance_settings($1)', [change]);
}

/**
 * The sandbox provider's API key as stored: sealed, so only a holder
 * of the master key (a worker) can open it. Null when none is stored.
 */
export async function read_sandbox_key(db: Db) {
	const { rows } = await db.query<{ sandbox_key: string | null }>(
		'SELECT sandbox_key FROM instance_settings',
	);

	return rows[0]?.sandbox_key ?? null;
}

/** Records what a worker found when it checked the sandbox host. */
export async function record_sandbox_host_check(
	db: Db,
	check: {
		host: string;
		cpus: number | null;
		memory_mb: number | null;
		error: string | null;
	},
) {
	await db.query('SELECT record_sandbox_host_check($1, $2, $3, $4)', [
		check.host,
		check.cpus,
		check.memory_mb,
		check.error?.slice(0, 500) ?? null,
	]);
}

/** Whether a run is queued, running or waiting for input in its tenant. */
export function run_is_live(
	db: Db,
	tenant_id: string,
	run_id: string,
) {
	return db.with_tenant(tenant_id, async (client) => {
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

import type {
	InstanceSettings,
	RunDetail,
	RunEvent,
	RunEventData,
	RunOutcome,
	RunPause,
	RunSummary,
	SandboxHostCheck,
	WorkflowInput,
} from '@werkerai/domain';
import type { Db } from './client.ts';
import { advance_factory_delegation } from './factory-delegations.ts';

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
			        r.pause, r.resumes,
			        EXISTS (SELECT 1 FROM factory_messages m WHERE m.run_id = r.id AND m.kind = 'request') AS factory_run,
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

			const report =
				done && outcome.result?.trim() ? outcome.result : null;

			// A lead that delegated and then reported nothing still hands
			// its task to the specialist; only a failed lead does not.
			const advanced = await advance_factory_delegation(
				client,
				tenant_id,
				run_id,
				report ??
					(done
						? 'The specialist completed without a report.'
						: 'The specialist run failed without a report.'),
				!done,
				report,
			);

			// Only explicit reports become product messages, never transcripts.
			if (report && !advanced) {
				await client.query(
					`INSERT INTO factory_messages (tenant_id, factory_id, thread_id, author, kind, author_agent_id, content, run_id)
					 SELECT tenant_id, factory_id, thread_id, 'agent', 'reply', recipient_agent_id, $2, run_id
					 FROM factory_messages WHERE run_id = $1 AND kind = 'request'
					 ON CONFLICT (run_id, kind) DO NOTHING`,
					[run_id, report],
				);
			}
		}

		if (updated.rowCount === 1) {
			await client.query(
				"SELECT pg_notify('factory_messages_changed', thread_id::text) FROM factory_messages WHERE run_id = $1 AND kind = 'request'",
				[run_id],
			);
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
			await client.query(
				`UPDATE factory_delegations SET pause_committed = true
				 WHERE lead_run_id = $1 AND lead_attempt = $2 AND specialist_run_id IS NULL`,
				[run_id, attempt],
			);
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
			await advance_factory_delegation(
				client,
				tenant_id,
				run_id,
				'The specialist run was cancelled without a report.',
				true,
			);
			await client.query(
				"SELECT pg_notify('factory_messages_changed', thread_id::text) FROM factory_messages WHERE run_id = $1 AND kind = 'request'",
				[run_id],
			);
		}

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
			                   instructions, workflow, generate, workflow_id, agent_id)
			 VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
			[
				tenant_id,
				run.connection_id,
				run.model_id,
				run.instructions,
				run.workflow,
				run.generate ?? false,
				run.workflow_id ?? null,
				run.agent_id ?? null,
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
			 ORDER BY r.queued_at DESC LIMIT 50`,
		);

		return rows;
	});
}

/** All waiting runs, including those older than the recent-runs limit. */
export function list_decisions(db: Db, tenant_id: string) {
	return db.with_tenant(tenant_id, async (client) => {
		const { rows } = await client.query<
			RunDetail & {
				factory_id: string | null;
				thread_id: string | null;
				/** The thread message a factory run answers, not its prompt. */
				request: string | null;
			}
		>(
			`SELECT ${run_summary_columns}, r.model_id, r.result, r.error,
			        r.pause->>'needs' AS needs, r.resumes,
			        origin.factory_id, origin.thread_id, origin.request
			 FROM runs r
			 LEFT JOIN LATERAL (
			   SELECT m.factory_id, m.thread_id, m.content AS request
			   FROM factory_messages m WHERE m.run_id = r.id AND m.kind = 'request'
			   UNION ALL
			   SELECT d.factory_id, d.thread_id, NULL FROM factory_delegations d
			   WHERE r.id IN (d.lead_run_id, d.specialist_run_id, d.followup_run_id)
			   LIMIT 1
			 ) origin ON true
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
			        r.result, r.error, r.pause->>'needs' AS needs, r.resumes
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
			`SELECT status, result, error, pause->>'needs' AS needs, resumes,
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

export type { InstanceSettings } from '@werkerai/domain';

/** The instance's operator-set settings. */
export async function read_instance_settings(db: Db) {
	const { rows } = await db.query<
		InstanceSettings & { host_check: SandboxHostCheck }
	>(
		`SELECT worker_concurrency, default_tenant_run_limit, sandbox_host,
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
	change: Partial<InstanceSettings>,
) {
	await db.query('SELECT update_instance_settings($1)', [change]);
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

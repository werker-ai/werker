import type {
	RunDetail,
	RunEvent,
	RunOutcome,
	RunSummary,
	WorkflowInput,
} from '@werkerai/domain';
import type { Db } from './client.ts';

/** Channel a trigger notifies when a run is queued. */
export const runs_queued_channel = 'runs_queued';
/** Channel notified with a run ID on each event or status change. */
export const run_events_channel = 'run_events';

export type ClaimedRun = {
	run_id: string;
	run_tenant_id: string;
	run_attempts: number;
};

export type RunForExecution = {
	id: string;
	connection_id: string;
	model_id: string;
	instructions: string;
	workflow: WorkflowInput | null;
	generate: boolean;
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
export async function claim_next_run(db: Db, lease: string) {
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
			`SELECT r.id, r.connection_id, r.model_id, r.instructions, r.workflow, r.generate,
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
) {
	return db.with_tenant(tenant_id, (client) =>
		client.query(
			`UPDATE runs SET lease_until = now() + $2::interval
			 WHERE id = $1 AND status = 'running'`,
			[run_id, lease],
		),
	);
}

export function finish_run(
	db: Db,
	tenant_id: string,
	run_id: string,
	outcome: Omit<RunOutcome, 'status'> & { status: 'done' | 'failed' },
) {
	return db.with_tenant(tenant_id, (client) =>
		client.query(
			`UPDATE runs SET status = $2, result = $3, error = $4,
			        finished_at = now(), lease_until = NULL
			 WHERE id = $1`,
			[
				run_id,
				outcome.status,
				outcome.result,
				outcome.error?.slice(0, 2000) ?? null,
			],
		),
	);
}

export function insert_run_event(
	db: Db,
	tenant_id: string,
	run_id: string,
	kind: string,
	text: string,
) {
	return db.with_tenant(tenant_id, (client) =>
		client.query(
			`INSERT INTO run_events (run_id, tenant_id, kind, text)
			 VALUES ($1, $2, $3, $4)`,
			[run_id, tenant_id, kind, text],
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
	},
) {
	return db.with_tenant(tenant_id, async (client) => {
		const { rows } = await client.query<{ id: string }>(
			`INSERT INTO runs (tenant_id, connection_id, model_id,
			                   instructions, workflow, generate)
			 VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
			[
				tenant_id,
				run.connection_id,
				run.model_id,
				run.instructions,
				run.workflow,
				run.generate ?? false,
			],
		);
		return rows[0]!.id;
	});
}

export function list_runs(db: Db, tenant_id: string) {
	return db.with_tenant(tenant_id, async (client) => {
		const { rows } = await client.query<RunSummary>(
			`SELECT id, status, instructions, attempts,
			        queued_at::text, (workflow IS NOT NULL OR generate) AS is_workflow
			 FROM runs ORDER BY queued_at DESC LIMIT 50`,
		);
		return rows;
	});
}

export function get_run(db: Db, tenant_id: string, run_id: string) {
	return db.with_tenant(tenant_id, async (client) => {
		const { rows } = await client.query<RunDetail>(
			`SELECT id, status, instructions, attempts, model_id, result,
			        error, queued_at::text, (workflow IS NOT NULL OR generate) AS is_workflow
			 FROM runs WHERE id = $1`,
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
			`SELECT id::int, at::text, kind, text FROM run_events
			 WHERE run_id = $1 AND id > $2 ORDER BY id`,
			[run_id, after],
		);
		const run = await client.query<RunOutcome>(
			'SELECT status, result, error FROM runs WHERE id = $1',
			[run_id],
		);
		return { events: events.rows, run: run.rows[0] };
	});
}

/** Stores a generated workflow on its run. Repeatable: the latest wins. */
export function save_generated_workflow(
	db: Db,
	tenant_id: string,
	run_id: string,
	workflow: WorkflowInput,
) {
	return db.with_tenant(tenant_id, (client) =>
		client.query('UPDATE runs SET workflow = $2 WHERE id = $1', [
			run_id,
			workflow,
		]),
	);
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

export type InstanceSettings = {
	worker_concurrency: number;
	default_tenant_run_limit: number | null;
	sandbox_image: string;
	sandbox_memory_mb: number | null;
	sandbox_cpus: number | null;
	sandbox_pids_limit: number | null;
	sandbox_network: 'none' | 'gateway';
	sandbox_allowed_hosts: string[];
};

/** The instance's operator-set settings. */
export async function read_instance_settings(db: Db) {
	const { rows } = await db.query<InstanceSettings>(
		`SELECT worker_concurrency, default_tenant_run_limit, sandbox_image,
		        sandbox_memory_mb, sandbox_cpus, sandbox_pids_limit,
		        sandbox_network, sandbox_allowed_hosts
		 FROM instance_settings`,
	);
	if (!rows[0]) throw new Error('instance_settings has no row');
	return rows[0];
}

/** Hosts with sandboxes of this adapter, across tenants (the sweep). */
export async function sandbox_hosts(db: Db, adapter: string) {
	const { rows } = await db.query<{ base_url: string | null }>(
		'SELECT base_url FROM sandbox_hosts($1)',
		[adapter],
	);
	return rows.map((row) => row.base_url);
}

/** Whether a run is still queued or running in its tenant. */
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
		return status === 'queued' || status === 'running';
	});
}

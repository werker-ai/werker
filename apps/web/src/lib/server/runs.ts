import { with_tenant } from './db.ts';

export type RunSummary = {
	id: string;
	status: string;
	instructions: string;
	attempts: number;
	queued_at: string;
	is_workflow: boolean;
};

export type RunEvent = {
	id: number;
	at: string;
	kind: string;
	text: string;
};

export type RunDetail = RunSummary & {
	model_id: string;
	result: string | null;
	error: string | null;
};

export const FINISHED = new Set(['done', 'failed']);

export function list_runs(tenant_id: string) {
	return with_tenant(tenant_id, async (client) => {
		const { rows } = await client.query<RunSummary>(
			`SELECT id, status, instructions, attempts,
			        queued_at::text, workflow IS NOT NULL AS is_workflow
			 FROM runs ORDER BY queued_at DESC LIMIT 50`,
		);
		return rows;
	});
}

export function get_run(tenant_id: string, run_id: string) {
	return with_tenant(tenant_id, async (client) => {
		const { rows } = await client.query<RunDetail>(
			`SELECT id, status, instructions, attempts, model_id, result,
			        error, queued_at::text, workflow IS NOT NULL AS is_workflow
			 FROM runs WHERE id = $1`,
			[run_id],
		);
		return rows[0];
	});
}

/** Events after `after`, plus the run's current status. */
export function read_run_events(
	tenant_id: string,
	run_id: string,
	after: number,
) {
	return with_tenant(tenant_id, async (client) => {
		const events = await client.query<RunEvent>(
			`SELECT id::int, at::text, kind, text FROM run_events
			 WHERE run_id = $1 AND id > $2 ORDER BY id`,
			[run_id, after],
		);
		const run = await client.query<{
			status: string;
			result: string | null;
			error: string | null;
		}>('SELECT status, result, error FROM runs WHERE id = $1', [
			run_id,
		]);
		return { events: events.rows, run: run.rows[0] };
	});
}

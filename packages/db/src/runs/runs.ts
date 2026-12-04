import type {
	RunEventData,
	RunPause,
	RunPicks,
	Shaping,
	WorkflowInput,
} from '@werkerai/domain';
import type { Db } from '../client/client.ts';
import {
	commit_factory_ask,
	notify_factory_turn,
	settle_factory_turn,
} from '../rooms/factory-rooms.ts';
import { is_starter_change_run } from '../starters/changes.ts';
import { active_statuses, finished_statuses } from '../statuses.ts';
import {
	clear_run_attachments,
	insert_run_attachments,
	type AttachmentFile,
} from './attachments.ts';

/** Channel a trigger notifies when a run is queued. */
export const runs_queued_channel = 'runs_queued';

/** Wakes workers to abort execution and clean up waiting sandboxes. */
export const runs_cancelled_channel = 'runs_cancelled';

/** Channel notified with a run ID on each event or status change. */
export const run_events_channel = 'run_events';

/**
 * Channel notified with a workspace ID when one of its runs is queued,
 * changes status, gets its agent or workflow, or reports a step.
 */
export const workspace_runs_channel = 'workspace_runs';

export type ClaimedRun = {
	run_id: string;
	run_workspace_id: string;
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
	/** Shape the work with the person before it is saved. */
	planning_model_id?: string | null;
	shape: boolean;
	factory_run: boolean;
	/**
	 * The run proposes a change to a starter or a factory's team, asked
	 * for in words.
	 */
	starter_change: boolean;
	/** Where it stopped for input, with the answer once given. */
	pause: RunPause | null;
	/** How many times it has been resumed after input. */
	resumes: number;
	/** The viewer's time zone when the work was described, if known. */
	time_zone: string | null;
	/** What the person picked when they described the work, if anything. */
	picks: RunPicks | null;
	/** The project they said to work in, while the workspace has it. */
	project_id: string | null;
	adapter: string;
	base_url: string | null;
	secret_id: string | null;
	/** Encrypted key; opened by the runtime with the master key. */
	sealed: string | null;
};

/**
 * Claims the next queued run, or one whose lease expired, across
 * workspaces, skipping workspaces at their running-runs cap
 * (`workspace_limits`, else the instance default).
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
	workspace_id: string,
	run_id: string,
) {
	return db.with_workspace(workspace_id, async (client) => {
		const { rows } = await client.query<RunForExecution>(
			`SELECT r.id, r.agent_id, r.connection_id, r.model_id, r.instructions, r.workflow, r.generate,
			        r.planning_model_id, r.shape, r.pause, r.resumes, r.time_zone, r.picks, r.project_id,
			        EXISTS (SELECT 1 FROM factory_turns t WHERE t.run_id = r.id) AS factory_run,
			        ${is_starter_change_run('r')} AS starter_change,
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
	workspace_id: string,
	run_id: string,
	lease: string,
	attempt: number,
) {
	return db.with_workspace(workspace_id, async (client) => {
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
	workspace_id: string,
	run_id: string,
	outcome: {
		status: 'done' | 'failed';
		result: string | null;
		error: string | null;
	},
	attempt: number,
) {
	return db.with_workspace(workspace_id, async (client) => {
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

			await clear_run_attachments(client, run_id, {
				require_save: true,
			});

			// Only an explicit report becomes a room message, never the transcript.
			await settle_factory_turn(client, workspace_id, run_id, {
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
	workspace_id: string,
	run_id: string,
	pause: RunPause,
	attempt: number,
) {
	return db.with_workspace(workspace_id, async (client) => {
		await client.query(
			'SELECT id FROM runs WHERE id = $1 FOR UPDATE',
			[run_id],
		);

		const updated = await client.query(
			`UPDATE runs SET status = 'needs_input', pause = $2,
			        lease_until = NULL, outcome = 'blocked'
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
	workspace_id: string,
	run_id: string,
) {
	return db.with_workspace(workspace_id, async (client) => {
		const updated = await client.query(
			`UPDATE runs SET status = 'cancelled', lease_until = NULL,
			        finished_at = now()
			 WHERE id = $1 AND status IN ${active_statuses}`,
			[run_id],
		);

		if (updated.rowCount === 1) {
			await clear_run_attachments(client, run_id);
			await settle_factory_turn(client, workspace_id, run_id, {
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
	workspace_id: string,
	run_ids: readonly string[],
) {
	return db.with_workspace(workspace_id, async (client) => {
		const { rows } = await client.query<{ id: string }>(
			`UPDATE runs SET archived_at = now()
			 WHERE id = ANY($1::uuid[]) AND archived_at IS NULL
			 AND status IN ${finished_statuses}
			 RETURNING id`,
			[run_ids],
		);

		return rows.map((row) => row.id);
	});
}

/** Puts an archived run back in lists of runs. False when it is not archived. */
export function restore_run(
	db: Db,
	workspace_id: string,
	run_id: string,
) {
	return db.with_workspace(workspace_id, async (client) => {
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
 * when the run is not waiting for input. `shaping` replaces where
 * shaping stands, when creation was answered while it shaped the work.
 */
export function answer_run(
	db: Db,
	workspace_id: string,
	run_id: string,
	answer: string,
	resumes: number,
	shaping?: Shaping,
) {
	return db.with_workspace(workspace_id, async (client) => {
		const updated = await client.query(
			`UPDATE runs SET status = 'queued', outcome = NULL,
			        pause = pause || jsonb_build_object('answer', $2::text)
			                || $4::jsonb,
			        resumes = resumes + 1
			 WHERE id = $1 AND status = 'needs_input' AND resumes = $3`,
			[
				run_id,
				answer,
				resumes,
				JSON.stringify(shaping ? { shaping } : {}),
			],
		);

		if (updated.rowCount === 1)
			await notify_factory_turn(client, run_id);

		return updated.rowCount === 1;
	});
}

export function insert_run_event(
	db: Db,
	workspace_id: string,
	run_id: string,
	kind: string,
	text: string,
	data: RunEventData | null = null,
) {
	return db.with_workspace(workspace_id, (client) =>
		client.query(
			`INSERT INTO run_events (run_id, workspace_id, kind, text, data)
			 VALUES ($1, $2, $3, $4, $5)`,
			[run_id, workspace_id, kind, text, data],
		),
	);
}

export function insert_run(
	db: Db,
	workspace_id: string,
	run: {
		connection_id: string;
		model_id: string;
		instructions: string;
		workflow: WorkflowInput | null;
		/** Generate the workflow from the instructions before running. */
		generate?: boolean;
		/** Shape the generated work with the person before it is saved. */
		planning_model_id?: string;
		shape?: boolean;
		/** The saved workflow `workflow` is a snapshot of. */
		workflow_id?: string | null;
		agent_id?: string | null;
		/** The viewer's IANA time zone, for generated schedules. */
		time_zone?: string | null;
		/** What the person picked beside the description, once checked. */
		picks?: RunPicks | null;
		/** The project they said to work in; it must be the workspace's. */
		project_id?: string | null;
		/** Files sent with the request, named and checked. */
		attachments?: readonly AttachmentFile[];
	},
) {
	return db.with_workspace(workspace_id, async (client) => {
		if (run.agent_id) {
			// Factory dispatch and standalone inserts serialize on this agent row.
			const member = await client.query(
				`SELECT a.id FROM agents a WHERE a.id = $1
				 AND EXISTS (SELECT 1 FROM factory_members m WHERE m.agent_id = a.id AND m.workspace_id = a.workspace_id)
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
				`SELECT 1 FROM factory_members WHERE workspace_id = $1 AND agent_id::text = ANY($2::text[]) LIMIT 1`,
				[workspace_id, step_agents],
			);

			if (members.rowCount)
				throw new TypeError(
					'Factory members must be launched from their factory.',
				);
		}

		const { rows } = await client.query<{ id: string }>(
			`INSERT INTO runs (workspace_id, connection_id, model_id,
			                   instructions, workflow, generate, workflow_id, agent_id,
			                   time_zone, shape, picks, project_id, planning_model_id)
			 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
			 RETURNING id`,
			[
				workspace_id,
				run.connection_id,
				run.model_id,
				run.instructions,
				run.workflow,
				run.generate ?? false,
				run.workflow_id ?? null,
				run.agent_id ?? null,
				run.time_zone ?? null,
				(run.generate && run.shape) ?? false,
				run.picks ?? null,
				run.project_id ?? null,
				run.planning_model_id ?? null,
			],
		);

		const run_id = rows[0]!.id;

		await insert_run_attachments(
			client,
			workspace_id,
			run_id,
			run.attachments ?? [],
		);

		return run_id;
	});
}

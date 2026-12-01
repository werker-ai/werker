import {
	cancel_run,
	get_run,
	get_run_plan,
	is_finished,
	list_audit,
	list_step_results,
	record_script_run,
	type Database,
} from '@werkerai/core';
import { finished_run_statuses, status_in } from '@werkerai/domain';
import type { RunEvidence } from './checks.ts';

/** Runs this script starts and stops are in the audit log under this name. */
export const script = 'eval:images';

/** Where the check's runs are: the database and the workspace they run in. */
export type Place = { db: Database; workspace_id: string };

/** The saved workflow or agent a generated run made. */
export type Saved = { workflow_id: string } | { agent_id: string };

/**
 * The image a run's sandbox was created from, from the audit log's
 * record of the sandbox being created; null when none was created.
 */
export async function started_from(
	{ db, workspace_id }: Place,
	run_id: string,
) {
	const events = await list_audit(db, workspace_id, {
		group: 'sandbox',
		entity_type: 'run',
		entity_id: run_id,
	});

	const created = events.find(
		(event) => event.action === 'sandbox.created',
	);

	const image = created?.data['image'];

	return image === undefined || image === null ? null : String(image);
}

/** Waits until every run has finished or `deadline` passes. */
export async function wait_for_runs(
	{ db, workspace_id }: Place,
	run_ids: readonly string[],
	deadline: number,
) {
	const waiting = new Set(run_ids);

	while (waiting.size && Date.now() < deadline) {
		for (const run_id of waiting) {
			const run = await get_run(db, workspace_id, run_id);

			// Finished includes waiting for an answer, which nobody here
			// can give.
			if (!run || is_finished(run.status)) waiting.delete(run_id);
		}

		if (waiting.size)
			await new Promise((done) => setTimeout(done, 3000));
	}
}

/**
 * Stops a run that did not end, so the check leaves nothing running:
 * one still going at the deadline, or one waiting for an answer,
 * which keeps its sandbox while it waits.
 */
export async function stop_unfinished(
	{ db, workspace_id }: Place,
	run_id: string,
) {
	const run = await get_run(db, workspace_id, run_id);

	if (!run || status_in(finished_run_statuses, run.status)) return;

	if (await cancel_run(db, workspace_id, run_id))
		await record_script_run(
			db,
			workspace_id,
			script,
			'run.cancelled',
			run_id,
		);
}

/**
 * What a run showed: how it ended, its plan's image, the image its
 * sandbox started from, its files, and the agent or workflow its
 * plan was saved as.
 */
export async function run_evidence(
	place: Place,
	run_id: string,
): Promise<RunEvidence & { saved: Saved | null }> {
	const { db, workspace_id } = place;
	const run = await get_run(db, workspace_id, run_id);
	const planned = await get_run_plan(db, workspace_id, run_id);
	const steps = await list_step_results(db, workspace_id, run_id);

	return {
		status: run?.status ?? 'missing',
		text: `${run?.result ?? ''}\n${run?.error ?? ''}`,
		picked: planned?.plan.sandbox_image ?? null,
		started_from: await started_from(place, run_id),
		kept: steps.flatMap((step) =>
			step.files.map((file) => file.name),
		),
		saved: planned?.saved ?? null,
	};
}

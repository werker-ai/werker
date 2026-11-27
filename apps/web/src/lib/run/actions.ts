import { runs_copy } from '#lib/messaging.js';
import type { RunStatus, RunSummary } from '@werkerai/domain';

/** What the signed-in member may do with runs, from the layout. */
export type RunPermissions = {
	readonly stop: boolean;
	/** Archive a finished run, and restore an archived one. */
	readonly archive: boolean;
	readonly run_agent: boolean;
	readonly run_workflow: boolean;
};

/**
 * Run again repeats the saved definition, or an older run's snapshot.
 * A run still being planned has neither yet, and a run that set up a
 * factory's team is repeated from the factory's page.
 */
export function can_rerun_run(
	run: Pick<
		RunSummary,
		| 'is_generating'
		| 'is_workflow'
		| 'is_team_setup'
		| 'is_starter_change'
	>,
	permissions: RunPermissions,
) {
	if (run.is_generating || run.is_team_setup || run.is_starter_change)
		return false;

	return run.is_workflow
		? permissions.run_workflow
		: permissions.run_agent;
}

export function can_stop_run(status: RunStatus) {
	return (
		status === 'queued' ||
		status === 'running' ||
		status === 'needs_input'
	);
}

/** Only a finished run can be archived; one still going is stopped first. */
export function can_archive_run(status: RunStatus) {
	return !can_stop_run(status);
}

/** Edits the reusable definition, never the execution snapshot. */
export function run_edit_href(
	run: Pick<RunSummary, 'agent_id' | 'workflow_id'>,
) {
	if (run.workflow_id) return `/workflows/${run.workflow_id}/builder`;

	if (run.agent_id) return `/agents/${run.agent_id}`;

	return undefined;
}

/**
 * What a run executes: a request whose work is not saved (still being
 * created, or it never was), a workflow, or an agent.
 */
export function run_kind_label(
	run: Pick<RunSummary, 'is_generating' | 'is_workflow'>,
) {
	if (run.is_generating) return runs_copy.planning;

	return run.is_workflow ? runs_copy.workflow : runs_copy.agent;
}

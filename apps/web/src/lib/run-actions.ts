import type { RunStatus, RunSummary } from '@werkerai/domain';

export function can_stop_run(status: RunStatus) {
	return (
		status === 'queued' ||
		status === 'running' ||
		status === 'needs_input'
	);
}

/** Edits the reusable definition, never the execution snapshot. */
export function run_edit_href(
	run: Pick<RunSummary, 'agent_id' | 'workflow_id'>,
) {
	return run.workflow_id
		? `/workflows/${run.workflow_id}/builder`
		: run.agent_id
			? `/agents/${run.agent_id}`
			: undefined;
}

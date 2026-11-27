import { expect, test } from 'vitest';
import {
	can_archive_run,
	can_rerun_run,
	can_stop_run,
	run_edit_href,
} from './actions.js';

test('offers stop for queued, executing and waiting runs, not finished ones', () => {
	for (const status of ['queued', 'running', 'needs_input'] as const)
		expect(can_stop_run(status)).toBe(true);

	for (const status of ['done', 'failed', 'cancelled'] as const)
		expect(can_stop_run(status)).toBe(false);
});

test('edits the saved definition rather than opening a new description', () => {
	expect(
		run_edit_href({ workflow_id: 'workflow', agent_id: null }),
	).toBe('/workflows/workflow/builder');
	expect(
		run_edit_href({ workflow_id: null, agent_id: 'agent' }),
	).toBe('/agents/agent');
	expect(
		run_edit_href({ workflow_id: null, agent_id: null }),
	).toBeUndefined();
});

test('run again needs a definition and the permission for its kind', () => {
	const all = {
		stop: true,
		archive: true,
		run_agent: true,
		run_workflow: true,
	};

	const agent = { is_generating: false, is_workflow: false };
	const workflow = { is_generating: false, is_workflow: true };
	expect(can_rerun_run(agent, all)).toBe(true);
	expect(can_rerun_run(workflow, all)).toBe(true);
	expect(
		can_rerun_run({ is_generating: true, is_workflow: true }, all),
	).toBe(false);
	expect(can_rerun_run(agent, { ...all, run_agent: false })).toBe(
		false,
	);
	expect(
		can_rerun_run(workflow, { ...all, run_workflow: false }),
	).toBe(false);
	expect(can_rerun_run({ ...agent, is_team_setup: true }, all)).toBe(
		false,
	);
	expect(
		can_rerun_run({ ...agent, is_starter_change: true }, all),
	).toBe(false);
});

test('only a finished run can be archived', () => {
	expect(
		(['done', 'failed', 'cancelled'] as const).map(can_archive_run),
	).toEqual([true, true, true]);
	expect(
		(['queued', 'running', 'needs_input'] as const).map(
			can_archive_run,
		),
	).toEqual([false, false, false]);
});

import { expect, test } from 'vitest';
import { can_stop_run, run_edit_href } from './run-actions.js';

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

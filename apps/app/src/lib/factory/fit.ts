import type { StarterChangeState } from '@werkerai/domain';

/**
 * Whether a new factory's team is still being fitted to its brief: its
 * latest change by asking is the one creation queued, and its run has
 * not ended. Messages wait until it has.
 */
export function team_fitting(state: StarterChangeState | undefined) {
	const change = state?.change;

	return !!change?.auto_apply && change.status === 'working';
}

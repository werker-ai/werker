import type { RunStatus, RunSummary } from '@werkerai/domain';
import { status_in, working_run_statuses } from '@werkerai/domain';

/** What a run is called: its saved workflow or agent, else its task. */
export function run_title(
	run: Pick<
		RunSummary,
		'workflow_name' | 'agent_name' | 'instructions'
	>,
) {
	const name = run.workflow_name ?? run.agent_name;

	if (name) return name;
	const task = run.instructions.trim().split('\n')[0] ?? '';

	return task.length > 60 ? `${task.slice(0, 59)}…` : task;
}

/** How many of the listed runs are working, and how many wait for the user. */
export function run_attention(runs: readonly RunSummary[]) {
	let active = 0;
	let waiting = 0;

	for (const run of runs) {
		if (status_in(working_run_statuses, run.status)) active++;
		else if (run.status === 'needs_input') waiting++;
	}

	return { active, waiting };
}

/** A change worth telling the user about when they are looking elsewhere. */
export type RunNotice = {
	readonly kind: 'needs_input' | 'done' | 'failed';
	readonly run: RunSummary;
};

const noticed = ['needs_input', 'done', 'failed'] as const;

const is_noticed = (status: RunStatus): status is RunNotice['kind'] =>
	noticed.some((kind) => kind === status);

/**
 * Runs that, between two reads of the list, finished, failed or
 * stopped to ask the user something. Only runs seen in both reads
 * count, so the first read and runs older than the list announce
 * nothing. Stopping a run is the user's own act and is not announced.
 */
export function run_notices(
	before: readonly RunSummary[] | undefined,
	after: readonly RunSummary[],
): RunNotice[] {
	if (!before) return [];
	const earlier = new Map(before.map((run) => [run.id, run.status]));
	const notices: RunNotice[] = [];

	for (const run of after) {
		const was = earlier.get(run.id);

		if (was === undefined || was === run.status) continue;

		if (!is_noticed(run.status)) continue;
		notices.push({ kind: run.status, run });
	}

	return notices;
}

/**
 * A workflow run's finished steps out of its total, for runs that are
 * under way; null for agent runs (a saved agent runs as one step),
 * runs still being planned, and runs that are over (their status says
 * how they ended).
 */
export function run_progress(
	run: Pick<RunSummary, 'status' | 'steps_done' | 'steps_total'>,
) {
	if (run.steps_total < 2) return null;

	if (run.status !== 'running' && run.status !== 'needs_input')
		return null;

	return {
		done: Math.min(run.steps_done, run.steps_total),
		total: run.steps_total,
	};
}

/**
 * Whether a run's notice is worth a toast on the page the person is
 * on: not on the run's own page or its creation page, and not in the
 * factory room its turn belongs to, where the reply shows in the chat.
 * A turn in another room, even of the same factory, is announced.
 */
export function toasts_here(
	run: Pick<RunSummary, 'id' | 'thread_id'>,
	pathname: string,
) {
	if (pathname === `/runs/${run.id}` || pathname === `/new/${run.id}`)
		return false;

	return !(
		run.thread_id &&
		/^\/factories\/[^/]+\/threads\/([^/]+)\/?$/.exec(
			pathname,
		)?.[1] === run.thread_id
	);
}

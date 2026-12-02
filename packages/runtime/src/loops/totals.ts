import {
	read_prices,
	read_run_totals_source,
	runs_needing_totals,
	write_run_interventions,
	write_run_totals,
	type Db,
	type RunTotals,
	type RunTotalsSource,
} from '@werkerai/db';
import type { PriceList, RunStatus } from '@werkerai/domain';
import { cost_parts, intervention_count } from '@werkerai/rules';

/** How often a worker looks for runs whose totals are not written. */
const sweep_ms = 60_000;

/** Maximum number of candidate IDs read per sweep. */
const sweep_limit = 5000;

const ended = (status: RunStatus) =>
	status === 'done' || status === 'failed' || status === 'cancelled';

/**
 * A run's totals from what was read of it, priced now. Model cost is
 * the run's `run_usage` total when the worker recorded one, as on the
 * run's own page, else its turns added up. Final once the run has
 * ended and no sandbox of it is still running, or an hour after it
 * ended whatever its sandbox events say.
 */
export function run_totals(
	run_id: string,
	source: RunTotalsSource,
	prices: PriceList,
): RunTotals {
	const sum = (
		pick: (agent: RunTotalsSource['agents'][number]) => number,
	) => source.agents.reduce((total, agent) => total + pick(agent), 0);

	const parts = cost_parts(
		source.usage.tokens > 0
			? source.usage.cost
			: sum((agent) => agent.model_cost),
		source.sandboxes,
		source.services,
		prices,
	);

	const sandbox_running = source.sandboxes.some(
		(sandbox) => sandbox.running,
	);

	return {
		run_id,
		work_id: source.work_id,
		work_started_at: source.work_started_at,
		workflow_id: source.workflow_id,
		agent_id: source.agent_id,
		factory_id: source.factory_id,
		thread_id: source.thread_id,
		model_id: source.model_id,
		workflow_version: source.workflow_version,
		agent_version: source.agent_version,
		factory_version: source.factory_version,
		task_key: source.task_key,
		task_title: source.task_title,
		status: source.status,
		final:
			ended(source.status) &&
			(!sandbox_running || source.ended_long_ago),
		finished_at: source.finished_at,
		turns: sum((agent) => agent.turns),
		work_ms: sum((agent) => agent.work_ms),
		input_tokens: sum((agent) => agent.input_tokens),
		output_tokens: sum((agent) => agent.output_tokens),
		cache_read_tokens: sum((agent) => agent.cache_read_tokens),
		cache_write_tokens: sum((agent) => agent.cache_write_tokens),
		model_cost: parts.model_cost,
		sandbox_seconds: parts.sandbox_seconds,
		sandbox_cost: parts.sandbox_cost,
		service_calls: parts.service_calls,
		service_cost: parts.service_cost,
		interventions: intervention_count(source.interventions),
	};
}

/**
 * Writes a run's totals. A row that is already final keeps its costs
 * as they were priced: only how often a person stepped in is updated.
 * A run that runs a failed one again also updates that run, where the
 * rerun is counted.
 */
export async function record_run_totals(
	db: Db,
	workspace_id: string,
	run_id: string,
	follow_rerun = true,
) {
	const source = await read_run_totals_source(
		db,
		workspace_id,
		run_id,
	);

	if (!source) return false;

	if (source.stored_final) {
		await write_run_interventions(
			db,
			workspace_id,
			run_id,
			intervention_count(source.interventions),
		);

		return false;
	}

	await write_run_totals(
		db,
		workspace_id,
		run_totals(run_id, source, await read_prices(db)),
		source.agents,
	);

	if (follow_rerun && source.rerun_of)
		await record_totals_after_run(
			db,
			workspace_id,
			source.rerun_of,
			false,
		);

	return true;
}

/**
 * Called when a run pauses or ends. Totals are worth having but never
 * worth failing a run over: a failure is logged and the sweep writes
 * them later.
 */
export async function record_totals_after_run(
	db: Db,
	workspace_id: string,
	run_id: string,
	follow_rerun = true,
): Promise<boolean> {
	try {
		return await record_run_totals(
			db,
			workspace_id,
			run_id,
			follow_rerun,
		);
	} catch (cause) {
		console.error(
			`run ${run_id}: totals were not written: ${cause instanceof Error ? cause.message : String(cause)}`,
		);

		return false;
	}
}

/**
 * Writes the totals of every run that has none, whose status has
 * changed, or that ended while its sandbox was still running. Covers
 * what no run's end wrote: a run stopped from the web app, one whose
 * worker died, and runs from before totals existed. Returns how many
 * it wrote.
 */
export async function sweep_run_totals(db: Db) {
	let written = 0;

	// Snapshot the candidates once: a nonfinal or failing row can still
	// be eligible immediately after it was tried.
	const runs = await runs_needing_totals(db, sweep_limit);

	for (const run of runs) {
		if (
			await record_totals_after_run(db, run.workspace_id, run.run_id)
		)
			written++;
	}

	return written;
}

/** Sweeps now and then on a timer; returns how to stop. */
export function start_totals(db: Db) {
	// One sweep at a time: one that outlasts the interval is not joined.
	let sweeping = false;

	const sweep = () => {
		if (sweeping) return;
		sweeping = true;
		void sweep_run_totals(db)
			.catch((cause: unknown) =>
				console.error(
					`run totals sweep failed: ${cause instanceof Error ? cause.message : String(cause)}`,
				),
			)
			.finally(() => {
				sweeping = false;
			});
	};

	const timer = setInterval(sweep, sweep_ms);
	sweep();

	return () => clearInterval(timer);
}

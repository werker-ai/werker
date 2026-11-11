import {
	claim_due_schedule,
	delete_schedule as db_delete_schedule,
	get_schedule as db_get_schedule,
	save_schedule as db_save_schedule,
	record_schedule_run,
	type Db,
	type ScheduleTarget,
} from '@werkerai/db';
import type { Schedule } from '@werkerai/domain';
import { run_model_connection } from './connections.ts';
import { is_id } from './ids.ts';
import { queue_run } from './runs.ts';

export type { ScheduleTarget };

/** The schedule's workflow or agent, if its ID is well-formed. */
function valid_target(target: ScheduleTarget) {
	return is_id(target.workflow_id ?? target.agent_id ?? '');
}

/** A saved workflow's or agent's schedule, or null when it has none. */
export async function get_schedule(
	db: Db,
	tenant_id: string,
	target: ScheduleTarget,
) {
	if (!valid_target(target)) return null;

	return db_get_schedule(db, tenant_id, target);
}

export type ScheduleInput = Pick<
	Schedule,
	| 'model_id'
	| 'every'
	| 'minute'
	| 'hour'
	| 'weekday'
	| 'time_zone'
	| 'enabled'
>;

/** What is wrong with a schedule, as sentences; empty when it is fine. */
export function schedule_problems(schedule: ScheduleInput) {
	const problems: string[] = [];

	const whole = (value: number, most: number) =>
		Number.isInteger(value) && value >= 0 && value <= most;

	if (!['hour', 'day', 'week'].includes(schedule.every))
		problems.push('Choose every hour, day or week.');

	if (!whole(schedule.minute, 59))
		problems.push('The minute must be from 0 to 59.');

	if (!whole(schedule.hour, 23))
		problems.push('The hour must be from 0 to 23.');

	if (!whole(schedule.weekday, 6))
		problems.push('Choose a day of the week.');

	try {
		new Intl.DateTimeFormat('en', { timeZone: schedule.time_zone });
	} catch {
		problems.push(`Unknown time zone ${schedule.time_zone}.`);
	}

	return problems;
}

/**
 * Sets when a saved workflow or agent runs by itself, replacing the
 * schedule it has. The model must be one the tenant can run now.
 * Problems are thrown as a TypeError; null when the workflow or agent
 * is not in the tenant.
 */
export async function save_schedule(
	db: Db,
	tenant_id: string,
	target: ScheduleTarget,
	schedule: ScheduleInput,
) {
	const problems = schedule_problems(schedule);

	if (problems.length) throw new TypeError(problems.join(' '));

	if (!valid_target(target)) return null;
	await run_model_connection(db, tenant_id, schedule.model_id);

	return db_save_schedule(db, tenant_id, target, schedule);
}

/** Removes a schedule; false when there was none. */
export async function delete_schedule(
	db: Db,
	tenant_id: string,
	target: ScheduleTarget,
) {
	if (!valid_target(target)) return false;

	return db_delete_schedule(db, tenant_id, target);
}

/**
 * Queues a run for every schedule that is due, and returns how many
 * were queued. Each occurrence is claimed by one worker. A run that
 * cannot be queued (its model is no longer offered, the workflow has
 * no steps) is recorded on the schedule as its last error; the
 * schedule keeps its next time.
 */
export async function run_due_schedules(db: Db) {
	let queued = 0;

	for (;;) {
		const due = await claim_due_schedule(db);

		if (!due) return queued;
		const tenant_id = due.schedule_tenant_id;

		try {
			const run_id = await queue_run(db, tenant_id, {
				model_id: due.schedule_model_id,
				...(due.schedule_workflow_id
					? { workflow_id: due.schedule_workflow_id }
					: { agent_id: due.schedule_agent_id ?? '' }),
			});

			await record_schedule_run(db, tenant_id, due.schedule_id, {
				run_id,
			});
			queued++;
		} catch (error) {
			await record_schedule_run(db, tenant_id, due.schedule_id, {
				error: error instanceof Error ? error.message : String(error),
			});
		}
	}
}

/**
 * Checks for due schedules now and every `interval_ms`. Returns a
 * function that stops it. A failed check is logged and tried again at
 * the next interval.
 */
export function start_scheduler(
	db: Db,
	options: { interval_ms?: number } = {},
) {
	let checking = false;

	const check = async () => {
		if (checking) return;
		checking = true;

		try {
			const queued = await run_due_schedules(db);

			if (queued) console.log(`scheduler queued ${queued} runs`);
		} catch (error) {
			console.error(
				`scheduler check failed: ${error instanceof Error ? error.message : String(error)}`,
			);
		} finally {
			checking = false;
		}
	};

	const timer = setInterval(
		() => void check(),
		options.interval_ms ?? 30_000,
	);

	void check();

	return () => clearInterval(timer);
}

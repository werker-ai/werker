import { runs_copy } from '#lib/messaging.js';
import {
	field_schedule,
	schedule_field_pattern,
} from '#lib/mentions/new-picks.js';
import { resumes_field } from '#lib/remote/remote-schemas.js';
import { get_run_interventions } from '#lib/remote/run-record.remote.js';
import { audit_run } from '#lib/server/audit.js';
import { db } from '#lib/server/db.js';
import {
	checked,
	found,
	membership_for,
} from '#lib/server/auth/guards.js';
import { permitted_feed } from '#lib/server/live/live.js';
import { run, run_form } from '#lib/server/api/operations.js';
import { command, form, query } from '$app/server';
import { error, redirect } from '@sveltejs/kit';
import {
	archive_runs as core_archive_runs,
	decline_offers as core_decline_offers,
	get_run as core_get_run,
	get_run_overview as core_get_run_overview,
	get_run_workflow as core_get_run_workflow,
	restore_run as core_restore_run,
	run_offer as core_run_offer,
	follow_decisions,
	follow_runs,
	list_query_schema,
	operate,
	time_zone_schema,
} from '@werkerai/core';
import * as v from 'valibot';

/**
 * The active workspace's latest runs (up to 50), sent again whenever one
 * of them changes. One stream per browser tab serves the runs page,
 * the dashboard, the sidebar and the header.
 */
export const watch_runs = query.live(async function* () {
	const { membership, values } = permitted_feed(
		'view:run',
		(workspace_id, options) => follow_runs(db, workspace_id, options),
	);

	for await (const runs of values) {
		yield { workspace_name: membership.workspace_name, runs };
	}
});

export const watch_decisions = query.live(async function* () {
	const { values } = permitted_feed(
		'view:run',
		(workspace_id, options) =>
			follow_decisions(db, workspace_id, options),
	);

	for await (const decisions of values) yield decisions;
});

/**
 * The active workspace's runs in numbers for the dashboard, counted in
 * the database. `time_zone` is the viewer's, so days are theirs. The
 * dashboard reads it again when watch_runs reports a change.
 */
export const get_run_overview = query(
	time_zone_schema,
	(time_zone) => {
		const membership = membership_for('view:run');

		return core_get_run_overview(
			db,
			membership.workspace_id,
			time_zone,
		);
	},
);

/**
 * One page of the active workspace's runs that are not archived,
 * searched, filtered and sorted in the database, so a search finds a
 * run on any page. The runs page reads it again when watch_runs
 * reports a change.
 */
export const get_runs_page = query(list_query_schema, (list) =>
	run(operate.runs_list, list),
);

/**
 * The steps a workflow run executes, each with its agent; null for an
 * agent run, or before generation has defined them.
 */
export const get_run_workflow = query(v.string(), async (id) => {
	const membership = membership_for('view:run');

	if (!/^[0-9a-f-]{36}$/i.test(id)) error(404, 'Not found');

	return core_get_run_workflow(db, membership.workspace_id, id);
});

/**
 * Chat models the active workspace's connections offer, oldest connection
 * first, for picking a run's model. No default is marked: there is no
 * default model setting yet, so a form can start on the first.
 */
export const get_run_models = query(() =>
	run(operate.workspace_models, {}),
);

/**
 * The tools the active workspace's setup gives a run, as `name@version`:
 * a bound classifier, the sandbox's shell and each connected
 * service's tools.
 */
export const get_capabilities = query(() =>
	run(operate.workspace_tools, {}),
);

/**
 * What the description on /new can mention with `@`: the workspace's
 * connected services, saved agents and workflows, projects and
 * starters, each kind only when the member's role may use it.
 */
export const get_mentionable = query(() =>
	run(operate.workspace_mentionable, {}),
);

const picked_ids = v.optional(
	v.pipe(
		v.array(v.pipe(v.string(), v.minLength(1))),
		v.maxLength(50),
	),
	[],
);

/**
 * Describes the work; generation chooses and saves an agent or
 * workflow, then runs it. What was picked from the `@` and `/` menus
 * comes as fields of its own, never read out of the description.
 */
export const queue_run = form(
	v.object({
		description: v.pipe(v.string(), v.trim(), v.minLength(1)),
		model_id: v.pipe(v.string(), v.minLength(1)),
		// The browser's zone, so "every morning" is the viewer's morning.
		time_zone: v.optional(time_zone_schema),
		connection_ids: picked_ids,
		agent_ids: picked_ids,
		workflow_ids: picked_ids,
		project_id: v.optional(v.string()),
		// A starter to make the team from.
		starter_id: v.optional(v.string()),
		// /agent, /workflow or /factory.
		kind: v.optional(v.picklist(['agent', 'workflow', 'factory'])),
		// /now: any value means start without shaping.
		now: v.optional(v.string()),
		// /schedule, as `every:hour:minute:weekday`.
		schedule: v.optional(
			v.pipe(v.string(), v.regex(schedule_field_pattern)),
		),
	}),
	async ({ now, schedule, project_id, starter_id, ...described }) => {
		const { run_id } = await run_form(operate.runs_start, {
			...described,
			// The person follows creation here, so it is shaped with
			// them, unless they picked /now.
			shape: true,
			project_id: project_id || undefined,
			starter_id: starter_id || undefined,
			now: !!now,
			schedule: field_schedule(schedule),
		});

		// Creation is followed on its own page until the work is saved.
		redirect(303, `/new/${run_id}`);
	},
);

/** A run with its result, for what shows one outside its own page. */
export const get_run_detail = query(v.string(), (run_id) =>
	run(operate.runs_get, { run_id }),
);

/** Executes the linked definition with its current edits and the same model. */
export const rerun_run = command(v.string(), async (id) => {
	const { run_id } = await run(operate.runs_rerun, { run_id: id });

	void get_run_interventions(id).refresh();

	return run_id;
});

/**
 * Runs saved work a creation offered, instead of making something new,
 * and stops the creation. Returns the new run's ID.
 */
export const run_offer = command(
	v.object({ run_id: v.string(), offer_id: v.string() }),
	async ({ run_id, offer_id }) => {
		const membership = membership_for('view:run');

		const run = found(
			await core_get_run(db, membership.workspace_id, run_id),
		);

		const offer = found(
			run.offers?.find((each) => each.id === offer_id),
		);

		membership_for(
			offer.kind === 'workflow' ? 'run:workflow' : 'run:agent',
		);

		const queued = await checked(() =>
			core_run_offer(db, membership.workspace_id, run_id, offer_id),
		);

		if (!queued) error(409, runs_copy.inactive);

		await audit_run(membership.workspace_id, 'run.queued', queued, {
			model_id: run.model_id,
			from: offer.kind,
		});
		await audit_run(membership.workspace_id, 'run.cancelled', run_id);

		return queued;
	},
);

/** Makes something new instead of the saved work a creation offered. */
export const decline_offers = command(
	v.object({ run_id: v.string(), resumes: v.number() }),
	async ({ run_id, resumes }) => {
		const membership = membership_for('run:workflow');

		if (
			!(await core_decline_offers(
				db,
				membership.workspace_id,
				run_id,
				resumes,
			))
		)
			error(409, runs_copy.inactive);
	},
);

/** Stops an execution, without deleting its definition or results. */
export const cancel_run = command(v.string(), async (run_id) => {
	await run(operate.runs_cancel, { run_id });
	void get_run_interventions(run_id).refresh();
});

/**
 * Archives finished runs: lists of runs leave them out, and nothing is
 * deleted. A run still going is skipped; it has to be stopped first.
 */
export const archive_runs = command(
	v.pipe(v.array(v.string()), v.minLength(1), v.maxLength(500)),
	async (ids) => {
		const membership = membership_for('delete:run');

		const archived = await core_archive_runs(
			db,
			membership.workspace_id,
			ids,
		);

		if (!archived.length) error(409, runs_copy.not_archivable);

		for (const id of archived)
			await audit_run(membership.workspace_id, 'run.archived', id);
	},
);

/** Puts an archived run back in lists of runs. */
export const restore_run = command(v.string(), async (id) => {
	const membership = membership_for('delete:run');

	if (!(await core_restore_run(db, membership.workspace_id, id)))
		error(409, runs_copy.not_archived);
	await audit_run(membership.workspace_id, 'run.restored', id);
});

/** A run's step reports, oldest first, each with its files. */
export const get_run_steps = query(v.string(), (run_id) =>
	run(operate.runs_steps, { run_id }),
);

const waiting = {
	run_id: v.pipe(v.string(), v.minLength(1)),
	resumes: resumes_field,
};

/** Answers a run waiting for input; the run continues from that step. */
export const answer_run = form(
	v.object({
		...waiting,
		answer: v.pipe(v.string(), v.trim(), v.minLength(1)),
	}),
	async (input) => {
		await run_form(operate.runs_answer, input);
		void get_run_interventions(input.run_id).refresh();
	},
);

/**
 * Answers the questions creation asked while it shaped the work, one
 * answer per question in the order asked (an empty one takes the
 * recommended answer); creation then carries on. `decision` "start"
 * is "just do it now": the work starts with no further stop.
 */
export const answer_creation = form(
	v.object({
		...waiting,
		answers: v.optional(v.array(v.pipe(v.string(), v.trim())), []),
		decision: v.optional(v.picklist(['answered', 'start'])),
	}),
	async (input) => {
		await run_form(operate.runs_answer_creation, input);
		void get_run_interventions(input.run_id).refresh();
	},
);

/** Approves the brief creation stopped with; the work is saved and starts. */
export const approve_brief = form(
	v.object(waiting),
	async (input) => {
		await run_form(operate.runs_approve_brief, input);
		void get_run_interventions(input.run_id).refresh();
	},
);

/**
 * "Just do it now" for a creation that is waiting: accepts every
 * recommended answer, or approves the brief, and starts the work.
 * False when it was not waiting for either.
 */
export const start_creation = command(
	v.object(waiting),
	async (input) => {
		const { started } = await run(operate.runs_start_creation, input);

		return started;
	},
);

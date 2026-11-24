import { list_query_schema } from '#lib/list-query.js';
import { runs_copy } from '#lib/messaging.js';
import {
	resumes_schema,
	time_zone_schema,
} from '#lib/remote-schemas.js';
import { audit_rerun, audit_run } from '#lib/server/audit.js';
import { db } from '#lib/server/db.js';
import {
	checked,
	checked_form,
	found,
	membership_for,
} from '#lib/server/guards.js';
import { permitted_feed } from '#lib/server/live.js';
import { command, form, query } from '$app/server';
import { error, invalid, redirect } from '@sveltejs/kit';
import {
	answer_creation as core_answer_creation,
	answer_run as core_answer_run,
	archive_runs as core_archive_runs,
	cancel_run as core_cancel_run,
	get_run as core_get_run,
	get_run_interventions as core_get_run_interventions,
	get_run_overview as core_get_run_overview,
	get_run_usage as core_get_run_usage,
	get_run_workflow as core_get_run_workflow,
	queue_run as core_queue_run,
	rerun_run as core_rerun_run,
	restore_run as core_restore_run,
	follow_decisions,
	follow_runs,
	list_files_page,
	list_run_models,
	list_runs_page,
	list_step_results,
	list_tenant_tools,
} from '@werkerai/core';
import * as v from 'valibot';

/**
 * The active tenant's latest runs (up to 50), sent again whenever one
 * of them changes. One stream per browser tab serves the runs page,
 * the dashboard, the sidebar and the header.
 */
export const watch_runs = query.live(async function* () {
	const { membership, values } = permitted_feed(
		'view:run',
		(tenant_id, options) => follow_runs(db, tenant_id, options),
	);

	for await (const runs of values) {
		yield { tenant_name: membership.tenant_name, runs };
	}
});

export const watch_decisions = query.live(async function* () {
	const { values } = permitted_feed(
		'view:run',
		(tenant_id, options) => follow_decisions(db, tenant_id, options),
	);

	for await (const decisions of values) yield decisions;
});

/**
 * The active tenant's runs in numbers for the dashboard, counted in
 * the database. `time_zone` is the viewer's, so days are theirs. The
 * dashboard reads it again when watch_runs reports a change.
 */
export const get_run_overview = query(
	time_zone_schema,
	(time_zone) => {
		const membership = membership_for('view:run');

		return core_get_run_overview(db, membership.tenant_id, time_zone);
	},
);

/**
 * One page of the active tenant's runs that are not archived,
 * searched, filtered and sorted in the database, so a search finds a
 * run on any page. The runs page reads it again when watch_runs
 * reports a change.
 */
export const get_runs_page = query(list_query_schema, (list) => {
	const membership = membership_for('view:run');

	return list_runs_page(db, membership.tenant_id, list);
});

/** One run in the active tenant; 404 when it is not there. */
export const get_run = query(v.string(), async (id) => {
	const membership = membership_for('view:run');

	return found(await core_get_run(db, membership.tenant_id, id));
});

/**
 * The steps a workflow run executes, each with its agent; null for an
 * agent run, or before generation has defined them.
 */
export const get_run_workflow = query(v.string(), async (id) => {
	const membership = membership_for('view:run');

	if (!/^[0-9a-f-]{36}$/i.test(id)) error(404, 'Not found');

	return core_get_run_workflow(db, membership.tenant_id, id);
});

/**
 * Chat models the active tenant's connections offer, oldest connection
 * first, for picking a run's model. No default is marked: there is no
 * default model setting yet, so a form can start on the first.
 */
export const get_run_models = query(() => {
	const membership = membership_for('view:run');

	return list_run_models(db, membership.tenant_id);
});

/**
 * The tools the active tenant's setup gives a run, as `name@version`:
 * a bound classifier, the sandbox's shell and each connected
 * service's tools.
 */
export const get_capabilities = query(async () => {
	const membership = membership_for('view:run');

	const { labels } = await list_tenant_tools(
		db,
		membership.tenant_id,
	);

	return labels.toSorted();
});

/** Describes the work; generation chooses and saves an agent or workflow, then runs it. */
export const queue_run = form(
	v.object({
		description: v.pipe(v.string(), v.trim(), v.minLength(1)),
		model_id: v.pipe(v.string(), v.minLength(1)),
		// The browser's zone, so "every morning" is the viewer's morning.
		time_zone: v.optional(time_zone_schema),
	}),
	async ({ description, model_id, time_zone }) => {
		const membership = membership_for('run:workflow');

		const run_id = await checked_form(() =>
			core_queue_run(db, membership.tenant_id, {
				model_id,
				describe: description,
				time_zone: time_zone ?? '',
			}),
		);

		await audit_run(membership.tenant_id, run_id, 'run.queued', {
			model_id,
			from: 'description',
		});

		// Creation is followed on its own page until the work is saved.
		redirect(303, `/new/${run_id}`);
	},
);

/**
 * Times a person stepped in on a run: questions answered, stops, and
 * runs of it again after it failed, from the audit log.
 */
export const get_run_interventions = query(v.string(), async (id) => {
	const membership = membership_for('view:run');

	return found(
		await core_get_run_interventions(db, membership.tenant_id, id),
	);
});

/** Executes the linked definition with its current edits and the same model. */
export const rerun_run = command(v.string(), async (id) => {
	const membership = membership_for('view:run');

	const run = found(await core_get_run(db, membership.tenant_id, id));
	membership_for(run.is_workflow ? 'run:workflow' : 'run:agent');

	const run_id = await checked(() =>
		core_rerun_run(db, membership.tenant_id, id),
	);

	// Names the run it repeats: a rerun after a failure is a time a
	// person stepped in on the run that failed.
	await audit_rerun(membership.tenant_id, run_id, run);
	void get_run_interventions(id).refresh();

	return run_id;
});

/** Stops an execution, without deleting its definition or results. */
export const cancel_run = command(v.string(), async (id) => {
	const membership = membership_for('update:run');

	if (!(await core_cancel_run(db, membership.tenant_id, id)))
		error(409, runs_copy.inactive);
	await audit_run(membership.tenant_id, id, 'run.cancelled');
	// Lists of runs follow the database (watch_runs).
	await get_run(id).refresh();
	void get_run_interventions(id).refresh();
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
			membership.tenant_id,
			ids,
		);

		if (!archived.length) error(409, runs_copy.not_archivable);

		for (const id of archived)
			await audit_run(membership.tenant_id, id, 'run.archived');

		// Lists of runs follow the database (watch_runs).
		if (ids.length === 1) await get_run(ids[0]!).refresh();
	},
);

/** Puts an archived run back in lists of runs. */
export const restore_run = command(v.string(), async (id) => {
	const membership = membership_for('delete:run');

	if (!(await core_restore_run(db, membership.tenant_id, id)))
		error(409, runs_copy.not_archived);
	await audit_run(membership.tenant_id, id, 'run.restored');
	await get_run(id).refresh();
});

/** A run's step reports, oldest first, each with its files. */
export const get_run_steps = query(v.string(), async (id) => {
	const membership = membership_for('view:run');

	return list_step_results(db, membership.tenant_id, id);
});

/**
 * One page of the active tenant's files from every run, searched,
 * filtered and sorted in the database.
 */
export const get_files_page = query(list_query_schema, (list) => {
	const membership = membership_for('view:run');

	return list_files_page(db, membership.tenant_id, list);
});

/** What a run spent, per model; empty when nothing was recorded. */
export const get_run_usage = query(v.string(), (id) => {
	const membership = membership_for('view:run');

	return core_get_run_usage(db, membership.tenant_id, id);
});

/** Answers a run waiting for input; the run continues from that step. */
export const answer_run = form(
	v.object({
		run_id: v.pipe(v.string(), v.minLength(1)),
		answer: v.pipe(v.string(), v.trim(), v.minLength(1)),
		resumes: resumes_schema,
	}),
	async ({ run_id, answer, resumes }) => {
		const membership = membership_for('run:workflow');

		const answered = await checked_form(() =>
			core_answer_run(
				db,
				membership.tenant_id,
				run_id,
				answer,
				resumes,
			),
		);

		if (!answered) invalid(runs_copy.stale_answer);
		await audit_run(membership.tenant_id, run_id, 'run.answered');
		void get_run(run_id).refresh();
		void get_run_interventions(run_id).refresh();
	},
);

/**
 * Gives creation the details it stopped to ask for, one answer per
 * question in the order asked; creation then carries on.
 */
export const answer_creation = form(
	v.object({
		run_id: v.pipe(v.string(), v.minLength(1)),
		answers: v.array(v.pipe(v.string(), v.trim(), v.minLength(1))),
		resumes: resumes_schema,
	}),
	async ({ run_id, answers, resumes }) => {
		const membership = membership_for('run:workflow');

		const answered = await checked_form(() =>
			core_answer_creation(
				db,
				membership.tenant_id,
				run_id,
				answers,
				resumes,
			),
		);

		if (!answered) invalid(runs_copy.stale_answer);
		await audit_run(membership.tenant_id, run_id, 'run.answered');
		void get_run(run_id).refresh();
		void get_run_interventions(run_id).refresh();
	},
);

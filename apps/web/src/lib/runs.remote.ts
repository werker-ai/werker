import { list_query_schema } from '#lib/list-query.js';
import { runs_copy } from '#lib/messaging.js';
import { require_permission } from '#lib/server/access.js';
import { audit_run } from '#lib/server/audit.js';
import { db } from '#lib/server/db.js';
import { while_permitted } from '#lib/server/live.js';
import { command, form, getRequestEvent, query } from '$app/server';
import { error, invalid, redirect } from '@sveltejs/kit';
import {
	answer_creation as core_answer_creation,
	answer_run as core_answer_run,
	archive_runs as core_archive_runs,
	cancel_run as core_cancel_run,
	get_run as core_get_run,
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
	const event = getRequestEvent();

	const membership = require_permission(event, 'view:run', {
		redirect_to_sign_in: false,
	});

	const feed = follow_runs(db, membership.tenant_id, {
		signal: event.request.signal,
	});

	for await (const runs of while_permitted(
		event,
		membership,
		'view:run',
		feed,
	)) {
		yield { tenant_name: membership.tenant_name, runs };
	}
});

export const watch_decisions = query.live(async function* () {
	const event = getRequestEvent();

	const membership = require_permission(event, 'view:run', {
		redirect_to_sign_in: false,
	});

	const feed = follow_decisions(db, membership.tenant_id, {
		signal: event.request.signal,
	});

	for await (const decisions of while_permitted(
		event,
		membership,
		'view:run',
		feed,
	))
		yield decisions;
});

/**
 * The active tenant's runs in numbers for the dashboard, counted in
 * the database. `time_zone` is the viewer's, so days are theirs. The
 * dashboard reads it again when watch_runs reports a change.
 */
export const get_run_overview = query(
	v.pipe(v.string(), v.maxLength(64)),
	(time_zone) => {
		const membership = require_permission(
			getRequestEvent(),
			'view:run',
			{ redirect_to_sign_in: false },
		);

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
	const membership = require_permission(
		getRequestEvent(),
		'view:run',
		{ redirect_to_sign_in: false },
	);

	return list_runs_page(db, membership.tenant_id, list);
});

/** One run in the active tenant; 404 when it is not there. */
export const get_run = query(v.string(), async (id) => {
	const membership = require_permission(
		getRequestEvent(),
		'view:run',
		{
			redirect_to_sign_in: false,
		},
	);

	const run = await core_get_run(db, membership.tenant_id, id);

	if (!run) error(404, 'Not found');

	return run;
});

/**
 * The steps a workflow run executes, each with its agent; null for an
 * agent run, or before generation has defined them.
 */
export const get_run_workflow = query(v.string(), async (id) => {
	const membership = require_permission(
		getRequestEvent(),
		'view:run',
		{
			redirect_to_sign_in: false,
		},
	);

	if (!/^[0-9a-f-]{36}$/i.test(id)) error(404, 'Not found');

	return core_get_run_workflow(db, membership.tenant_id, id);
});

/**
 * Chat models the active tenant's connections offer, oldest connection
 * first, for picking a run's model. No default is marked: there is no
 * default model setting yet, so a form can start on the first.
 */
export const get_run_models = query(() => {
	const membership = require_permission(
		getRequestEvent(),
		'view:run',
		{
			redirect_to_sign_in: false,
		},
	);

	return list_run_models(db, membership.tenant_id);
});

/**
 * The tools the active tenant's setup gives a run, as `name@version`:
 * a bound classifier, the sandbox's shell and each connected
 * service's tools.
 */
export const get_capabilities = query(async () => {
	const membership = require_permission(
		getRequestEvent(),
		'view:run',
		{
			redirect_to_sign_in: false,
		},
	);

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
		time_zone: v.optional(v.pipe(v.string(), v.maxLength(64))),
	}),
	async ({ description, model_id, time_zone }) => {
		const membership = require_permission(
			getRequestEvent(),
			'run:workflow',
			{ redirect_to_sign_in: false },
		);

		let run_id: string;

		try {
			run_id = await core_queue_run(db, membership.tenant_id, {
				model_id,
				describe: description,
				time_zone: time_zone ?? '',
			});
		} catch (failure) {
			if (failure instanceof TypeError) invalid(failure.message);
			throw failure;
		}

		await audit_run(membership.tenant_id, run_id, 'run.queued', {
			model_id,
			from: 'description',
		});

		// Creation is followed on its own page until the work is saved.
		redirect(303, `/new/${run_id}`);
	},
);

/** Executes the linked definition with its current edits and the same model. */
export const rerun_run = command(v.string(), async (id) => {
	const membership = require_permission(
		getRequestEvent(),
		'view:run',
		{ redirect_to_sign_in: false },
	);

	const run = await core_get_run(db, membership.tenant_id, id);

	if (!run) error(404, 'Not found');
	require_permission(
		getRequestEvent(),
		run.is_workflow ? 'run:workflow' : 'run:agent',
		{ redirect_to_sign_in: false },
	);

	try {
		return await core_rerun_run(db, membership.tenant_id, id);
	} catch (failure) {
		if (failure instanceof TypeError) error(400, failure.message);
		throw failure;
	}
});

/** Stops an execution, without deleting its definition or results. */
export const cancel_run = command(v.string(), async (id) => {
	const membership = require_permission(
		getRequestEvent(),
		'update:run',
		{ redirect_to_sign_in: false },
	);

	if (!(await core_cancel_run(db, membership.tenant_id, id)))
		error(409, runs_copy.inactive);
	await audit_run(membership.tenant_id, id, 'run.cancelled');
	// Lists of runs follow the database (watch_runs).
	await get_run(id).refresh();
});

/**
 * Archives finished runs: lists of runs leave them out, and nothing is
 * deleted. A run still going is skipped; it has to be stopped first.
 */
export const archive_runs = command(
	v.pipe(v.array(v.string()), v.minLength(1), v.maxLength(500)),
	async (ids) => {
		const membership = require_permission(
			getRequestEvent(),
			'delete:run',
			{ redirect_to_sign_in: false },
		);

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
	const membership = require_permission(
		getRequestEvent(),
		'delete:run',
		{ redirect_to_sign_in: false },
	);

	if (!(await core_restore_run(db, membership.tenant_id, id)))
		error(409, runs_copy.not_archived);
	await audit_run(membership.tenant_id, id, 'run.restored');
	await get_run(id).refresh();
});

/** A run's step reports, oldest first, each with its files. */
export const get_run_steps = query(v.string(), async (id) => {
	const membership = require_permission(
		getRequestEvent(),
		'view:run',
		{ redirect_to_sign_in: false },
	);

	return list_step_results(db, membership.tenant_id, id);
});

/**
 * One page of the active tenant's files from every run, searched,
 * filtered and sorted in the database.
 */
export const get_files_page = query(list_query_schema, (list) => {
	const membership = require_permission(
		getRequestEvent(),
		'view:run',
		{ redirect_to_sign_in: false },
	);

	return list_files_page(db, membership.tenant_id, list);
});

/** What a run spent, per model; empty when nothing was recorded. */
export const get_run_usage = query(v.string(), (id) => {
	const membership = require_permission(
		getRequestEvent(),
		'view:run',
		{ redirect_to_sign_in: false },
	);

	return core_get_run_usage(db, membership.tenant_id, id);
});

/** Answers a run waiting for input; the run continues from that step. */
export const answer_run = form(
	v.object({
		run_id: v.pipe(v.string(), v.minLength(1)),
		answer: v.pipe(v.string(), v.trim(), v.minLength(1)),
		resumes: v.pipe(
			v.string(),
			v.regex(/^\d+$/),
			v.transform(Number),
			v.integer(),
			v.minValue(0),
			v.maxValue(2147483647),
		),
	}),
	async ({ run_id, answer, resumes }) => {
		const membership = require_permission(
			getRequestEvent(),
			'run:workflow',
			{ redirect_to_sign_in: false },
		);

		let answered: boolean;

		try {
			answered = await core_answer_run(
				db,
				membership.tenant_id,
				run_id,
				answer,
				resumes,
			);
		} catch (failure) {
			if (failure instanceof TypeError) invalid(failure.message);
			throw failure;
		}

		if (!answered) invalid(runs_copy.stale_answer);
		await audit_run(membership.tenant_id, run_id, 'run.answered');
		void get_run(run_id).refresh();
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
		resumes: v.pipe(
			v.string(),
			v.regex(/^\d+$/),
			v.transform(Number),
			v.integer(),
			v.minValue(0),
			v.maxValue(2147483647),
		),
	}),
	async ({ run_id, answers, resumes }) => {
		const membership = require_permission(
			getRequestEvent(),
			'run:workflow',
			{ redirect_to_sign_in: false },
		);

		let answered: boolean;

		try {
			answered = await core_answer_creation(
				db,
				membership.tenant_id,
				run_id,
				answers,
				resumes,
			);
		} catch (failure) {
			if (failure instanceof TypeError) invalid(failure.message);
			throw failure;
		}

		if (!answered) invalid(runs_copy.stale_answer);
		await audit_run(membership.tenant_id, run_id, 'run.answered');
		void get_run(run_id).refresh();
	},
);

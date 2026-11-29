import { list_query_schema } from '#lib/list-query.js';
import { picks_copy, runs_copy } from '#lib/messaging.js';
import {
	field_schedule,
	schedule_field_pattern,
} from '#lib/new-picks.js';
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
import { mention_rights, refused_picks } from '#lib/server/picks.js';
import { command, form, query } from '$app/server';
import { error, invalid, redirect } from '@sveltejs/kit';
import {
	answer_creation as core_answer_creation,
	answer_run as core_answer_run,
	approve_brief as core_approve_brief,
	archive_runs as core_archive_runs,
	cancel_run as core_cancel_run,
	decline_offers as core_decline_offers,
	get_run as core_get_run,
	get_run_batch as core_get_run_batch,
	get_run_interventions as core_get_run_interventions,
	get_run_overview as core_get_run_overview,
	get_run_usage as core_get_run_usage,
	get_run_workflow as core_get_run_workflow,
	queue_run as core_queue_run,
	rerun_run as core_rerun_run,
	restore_run as core_restore_run,
	run_offer as core_run_offer,
	start_creation as core_start_creation,
	follow_decisions,
	follow_runs,
	list_mentionable,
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

/**
 * What the description on /new can mention with `@`: the tenant's
 * connected services, saved agents and workflows, projects and
 * starters, each kind only when the member's role may use it.
 */
export const get_mentionable = query(async () => {
	const membership = membership_for('run:workflow');
	const rights = mention_rights(membership);
	const all = await list_mentionable(db, membership.tenant_id);

	return {
		connections: rights.connections ? all.connections : [],
		agents: rights.agents ? all.agents : [],
		workflows: rights.workflows ? all.workflows : [],
		projects: rights.projects ? all.projects : [],
		starters: rights.starters ? all.starters : [],
	};
});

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
	async ({ description, model_id, time_zone, ...picked }) => {
		const membership = membership_for('run:workflow');

		const picks = {
			connection_ids: picked.connection_ids,
			agent_ids: picked.agent_ids,
			workflow_ids: picked.workflow_ids,
			project_id: picked.project_id || undefined,
			starter_id: picked.starter_id || undefined,
			kind: picked.kind,
			now: !!picked.now,
			schedule: field_schedule(picked.schedule),
		};

		const [refused] = refused_picks(membership, picks);

		if (refused) invalid(picks_copy.not_allowed[refused]);

		const run_id = await checked_form(() =>
			core_queue_run(db, membership.tenant_id, {
				model_id,
				describe: description,
				// The person follows creation here, so it is shaped with
				// them, unless they picked /now.
				shape: true,
				time_zone: time_zone ?? '',
				picks,
			}),
		);

		await audit_run(membership.tenant_id, run_id, 'run.queued', {
			model_id,
			from: 'description',
			...(picks.project_id && { project_id: picks.project_id }),
			...(picks.starter_id && { starter_id: picks.starter_id }),
			...(picks.kind && { kind: picks.kind }),
			...(picks.now && { now: true }),
			...(picks.schedule && { schedule: picked.schedule ?? '' }),
			mentioned:
				picks.connection_ids.length +
				picks.agent_ids.length +
				picks.workflow_ids.length,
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

/** A run being created, for the New factory dialog to follow it. */
export const get_creation_run = query(v.string(), async (id) => {
	const membership = membership_for('view:run');

	return found(await core_get_run(db, membership.tenant_id, id));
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

/**
 * Runs saved work a creation offered, instead of making something new,
 * and stops the creation. Returns the new run's ID.
 */
export const run_offer = command(
	v.object({ run_id: v.string(), offer_id: v.string() }),
	async ({ run_id, offer_id }) => {
		const membership = membership_for('view:run');

		const run = found(
			await core_get_run(db, membership.tenant_id, run_id),
		);

		const offer = found(
			run.offers?.find((each) => each.id === offer_id),
		);

		membership_for(
			offer.kind === 'workflow' ? 'run:workflow' : 'run:agent',
		);

		const queued = await checked(() =>
			core_run_offer(db, membership.tenant_id, run_id, offer_id),
		);

		if (!queued) error(409, runs_copy.inactive);

		await audit_run(membership.tenant_id, queued, 'run.queued', {
			model_id: run.model_id,
			from: offer.kind,
		});
		await audit_run(membership.tenant_id, run_id, 'run.cancelled');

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
				membership.tenant_id,
				run_id,
				resumes,
			))
		)
			error(409, runs_copy.inactive);
	},
);

/** Stops an execution, without deleting its definition or results. */
export const cancel_run = command(v.string(), async (id) => {
	const membership = membership_for('update:run');

	if (!(await core_cancel_run(db, membership.tenant_id, id)))
		error(409, runs_copy.inactive);
	await audit_run(membership.tenant_id, id, 'run.cancelled');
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
	},
);

/** Puts an archived run back in lists of runs. */
export const restore_run = command(v.string(), async (id) => {
	const membership = membership_for('delete:run');

	if (!(await core_restore_run(db, membership.tenant_id, id)))
		error(409, runs_copy.not_archived);
	await audit_run(membership.tenant_id, id, 'run.restored');
});

/** A run's step reports, oldest first, each with its files. */
export const get_run_steps = query(v.string(), async (id) => {
	const membership = membership_for('view:run');

	return list_step_results(db, membership.tenant_id, id);
});

/** The jobs a run queued, one per item; empty when it queued none. */
export const get_run_batch = query(v.string(), async (id) => {
	const membership = membership_for('view:run');

	return core_get_run_batch(db, membership.tenant_id, id);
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
		void get_run_interventions(run_id).refresh();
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
		run_id: v.pipe(v.string(), v.minLength(1)),
		answers: v.optional(v.array(v.pipe(v.string(), v.trim())), []),
		resumes: resumes_schema,
		decision: v.optional(v.picklist(['answered', 'start'])),
	}),
	async ({ run_id, answers, resumes, decision }) => {
		const membership = membership_for('run:workflow');

		const answered = await checked_form(() =>
			core_answer_creation(
				db,
				membership.tenant_id,
				run_id,
				answers,
				resumes,
				decision,
			),
		);

		if (!answered) invalid(runs_copy.stale_answer);
		await audit_run(membership.tenant_id, run_id, 'run.answered');
		void get_run_interventions(run_id).refresh();
	},
);

/** Approves the brief creation stopped with; the work is saved and starts. */
export const approve_brief = form(
	v.object({
		run_id: v.pipe(v.string(), v.minLength(1)),
		resumes: resumes_schema,
	}),
	async ({ run_id, resumes }) => {
		const membership = membership_for('run:workflow');

		const approved = await checked_form(() =>
			core_approve_brief(db, membership.tenant_id, run_id, resumes),
		);

		if (!approved) invalid(runs_copy.stale_answer);
		await audit_run(membership.tenant_id, run_id, 'run.answered');
		void get_run_interventions(run_id).refresh();
	},
);

/**
 * "Just do it now" for a creation that is waiting: accepts every
 * recommended answer, or approves the brief, and starts the work.
 * False when it was not waiting for either.
 */
export const start_creation = command(
	v.object({
		run_id: v.pipe(v.string(), v.minLength(1)),
		resumes: resumes_schema,
	}),
	async ({ run_id, resumes }) => {
		const membership = membership_for('run:workflow');

		const started = await checked(() =>
			core_start_creation(db, membership.tenant_id, run_id, resumes),
		);

		if (started)
			await audit_run(membership.tenant_id, run_id, 'run.answered');

		return started;
	},
);

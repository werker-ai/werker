import { audit } from '#lib/server/audit.js';
import { db } from '#lib/server/db.js';
import {
	checked,
	found,
	membership_for,
} from '#lib/server/auth/guards.js';
import { command, query } from '$app/server';
import {
	get_run_scores as core_get_run_scores,
	save_score as core_save_score,
	get_score_summaries,
	list_agents,
	list_factories,
	list_workflows,
	queue_score_backfill,
	short,
} from '@werkerai/core';
import {
	observability_ranges,
	score_backfill_limit,
	score_scope_kinds,
} from '@werkerai/domain';
import * as v from 'valibot';

const range = v.picklist(
	observability_ranges.map((item) => item.key),
);

/** Each score definition with its verdicts over a range. */
export const get_scores = query(range, (chosen) => {
	const membership = membership_for('view:run');

	return get_score_summaries(db, membership.workspace_id, chosen);
});

/** A run's verdicts; only the workspace's own runs. */
export const get_run_scores = query(v.string(), (run_id) => {
	const membership = membership_for('view:run');

	return core_get_run_scores(db, membership.workspace_id, run_id);
});

/** What a score can be about: the workspace's agents, workflows and factories. */
export const get_score_targets = query(async () => {
	const { workspace_id } = membership_for('configure:settings');

	const [agents, workflows, factories] = await Promise.all([
		list_agents(db, workspace_id),
		list_workflows(db, workspace_id),
		list_factories(db, workspace_id),
	]);

	const named = (items: readonly { id: string; name: string }[]) =>
		items.map(({ id, name }) => ({ id, name }));

	return {
		agent: named(agents),
		workflow: named(workflows),
		factory: named(factories),
	};
});

/** Adds a score definition, or changes or switches off one. */
export const save_score = command(
	v.object({
		id: v.nullable(v.string()),
		name: v.string(),
		question: v.string(),
		scope_kind: v.picklist(score_scope_kinds),
		scope_id: v.nullable(v.string()),
		sample_percent: v.number(),
		enabled: v.boolean(),
		include_trace: v.boolean(),
	}),
	async ({ id, ...input }) => {
		const membership = membership_for('configure:settings');

		const saved = found(
			await checked(() =>
				core_save_score(db, membership.workspace_id, id, input),
			),
		);

		const name = input.name.trim();

		await audit(membership.workspace_id, {
			action: 'score.saved',
			message: `${id ? 'Changed' : 'Added'} score ${name}${input.enabled ? '' : ' (switched off)'}.`,
			entities: [
				{ type: 'score', id: saved, label: name, role: 'primary' },
			],
			data: {
				scope: input.scope_kind,
				sample_percent: input.sample_percent,
				enabled: input.enabled,
				include_trace: input.include_trace,
			},
		});

		return saved;
	},
);

/**
 * Puts a definition's last runs up for scoring; a worker judges them.
 * Returns how many were queued.
 */
export const score_past_runs = command(
	v.object({
		definition_id: v.string(),
		count: v.pipe(
			v.number(),
			v.integer(),
			v.minValue(1),
			v.maxValue(score_backfill_limit),
		),
	}),
	async ({ definition_id, count }) => {
		const membership = membership_for('configure:settings');

		const queued = await checked(() =>
			queue_score_backfill(
				db,
				membership.workspace_id,
				definition_id,
				count,
			),
		);

		if (queued === null) found(null);

		await audit(membership.workspace_id, {
			action: 'score.backfill_queued',
			message: `Put the last ${count} runs up for score ${short(definition_id)}.`,
			entities: [
				{
					type: 'score',
					id: definition_id,
					label: short(definition_id),
					role: 'primary',
				},
			],
			data: { asked: count, queued },
		});

		return queued ?? 0;
	},
);

import {
	get_factories,
	get_factory,
} from '#lib/remote/factories.remote.js';
import {
	get_factory_starters,
	get_starter_overview,
	get_starter_overviews,
} from '#lib/remote/factory-starters.remote.js';
import { audit } from '#lib/server/audit.js';
import { author } from '#lib/server/author.js';
import { db } from '#lib/server/db.js';
import {
	checked,
	found,
	membership_for,
} from '#lib/server/auth/guards.js';
import { command, query } from '$app/server';
import {
	apply_change as core_apply_change,
	ask_change as core_ask_change,
	discard_change as core_discard_change,
	list_workspace_models,
	read_change,
	short,
} from '@werkerai/core';
import type { ChangeTarget } from '@werkerai/domain';
import * as v from 'valibot';

/**
 * Changing a team by asking: a saved team (starter) or a factory's
 * team. A run proposes the team after the request, shown
 * as a diff before anything is saved, then applied or discarded. Each
 * page also streams its latest change live as `change`.
 */

const id = v.pipe(v.string(), v.minLength(1));

const target = v.variant('kind', [
	v.object({ kind: v.literal('starter'), id }),
	v.object({ kind: v.literal('factory'), id }),
]);

const models = (workspace_id: string) => () =>
	list_workspace_models(db, workspace_id);

/** What the audit names: a factory whose team changes, and the run. */
function entities(
	changed: ChangeTarget,
	name: string,
	run_id?: string | null,
) {
	return [
		...(changed.kind === 'factory'
			? [
					{
						type: 'factory',
						id: changed.id,
						label: name,
						role: 'primary',
					} as const,
				]
			: []),
		...(run_id
			? [
					{
						type: 'run',
						id: run_id,
						label: short(run_id),
						role: 'related',
					} as const,
				]
			: []),
	];
}

/** What the audit keeps: what changed, by kind and ID. */
function facts(changed: ChangeTarget, change_id: string) {
	return {
		target: changed.kind,
		id: changed.id,
		change_id,
	};
}

/** Reads a target again wherever its pages show it. */
function refresh(changed: ChangeTarget) {
	const reads: Promise<unknown>[] = [get_change(changed).refresh()];

	if (changed.kind === 'starter')
		reads.push(
			get_starter_overview(changed.id).refresh(),
			get_starter_overviews().refresh(),
			get_factory_starters().refresh(),
		);
	else
		reads.push(
			get_factory(changed.id).refresh(),
			get_factories().refresh(),
		);

	return Promise.all(reads);
}

/**
 * A team's latest change by asking, with what its run has said: for a
 * factory also how its team being fitted to its brief stands
 * (`change.auto_apply`), and why when it failed (`change.error`).
 */
export const get_change = query(target, (changed) => {
	const { workspace_id } = membership_for('view:agent');

	return read_change(db, workspace_id, changed);
});

/** Asks for a change to a team in words; nothing is saved yet. */
export const ask_change = command(
	v.object({ target, request: v.string() }),
	async ({ target: changed, request }) => {
		const { workspace_id } = membership_for('update:agent');

		const asked = found(
			await checked(() =>
				core_ask_change(
					db,
					workspace_id,
					changed,
					request,
					models(workspace_id),
					{ by: author() },
				),
			),
		);

		await audit(workspace_id, {
			action: asked.run_id
				? 'factory.starter_change_queued'
				: 'factory.starter_change_failed',
			message: asked.run_id
				? `Asked for a change to ${asked.name}.`
				: `Could not start a change to ${asked.name}.`,
			entities: entities(changed, asked.name, asked.run_id),
			data: facts(changed, asked.change_id),
		});
		await get_change(changed).refresh();

		return asked;
	},
);

/** Writes a waiting proposal to its team, as its next version. */
export const apply_change = command(id, async (change_id) => {
	const { workspace_id } = membership_for('update:agent');

	const applied = found(
		await checked(() =>
			core_apply_change(db, workspace_id, change_id, author()),
		),
	);

	await audit(workspace_id, {
		action: 'factory.starter_changed',
		message: `Applied a proposed change to ${applied.name}.`,
		entities: entities(applied.target, applied.name),
		data: facts(applied.target, change_id),
	});
	await refresh(applied.target);

	return applied;
});

/** Discards a waiting proposal; the team is not changed. */
export const discard_change = command(id, async (change_id) => {
	const { workspace_id } = membership_for('update:agent');

	const discarded = found(
		await core_discard_change(db, workspace_id, change_id),
	);

	await audit(workspace_id, {
		action: 'factory.starter_change_discarded',
		message: `Discarded a proposed change to ${discarded.name}.`,
		entities: entities(discarded.target, discarded.name),
		data: facts(discarded.target, change_id),
	});
	await get_change(discarded.target).refresh();

	return discarded;
});

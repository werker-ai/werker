import { get_factory } from '#lib/remote/factories.remote.js';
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
	create_starter as core_create_starter,
	delete_factory_starter as core_delete_factory_starter,
	edit_starter_member as core_edit_starter_member,
	edit_starter_settings as core_edit_starter_settings,
	edit_starter_team as core_edit_starter_team,
	get_factory_starters as core_get_factory_starters,
	get_starter_overview as core_get_starter_overview,
	rename_factory_starter as core_rename_factory_starter,
	save_factory_as_starter as core_save_factory_as_starter,
	update_starter_from_factory as core_update_starter_from_factory,
	list_starter_candidates,
	list_starter_overviews,
	list_workspace_models,
	preview_starter_copy,
} from '@werkerai/core';
import { factory_max_teams } from '@werkerai/domain';
import {
	factory_max_agents,
	team_text_limits,
} from '@werkerai/rules';
import * as v from 'valibot';

const id = v.pipe(v.string(), v.minLength(1));

const factory_entity = (factory_id: string, label: string) =>
	({
		type: 'factory',
		id: factory_id,
		label,
		role: 'related',
	}) as const;

/** The saved teams new factories can be created from. */
export const get_factory_starters = query(() => {
	const membership = membership_for('view:agent');

	return core_get_factory_starters(db, membership.workspace_id);
});

/**
 * The starters with how the factories made from each have done and
 * which of those have drifted from it.
 */
export const get_starter_overviews = query(() => {
	const membership = membership_for('view:agent');

	return list_starter_overviews(db, membership.workspace_id);
});

/** Factories with no starter, offered to save as one. */
export const get_starter_candidates = query(() => {
	const membership = membership_for('view:agent');

	return list_starter_candidates(db, membership.workspace_id);
});

/** One starter's overview; a 404 when there is none. */
export const get_starter_overview = query(id, async (starter_id) => {
	const membership = membership_for('view:agent');

	return found(
		await core_get_starter_overview(
			db,
			membership.workspace_id,
			starter_id,
		),
	);
});

/** What copying a factory's team back to its starter would change; null without a starter. */
export const get_starter_copy_preview = query(
	id,
	async (factory_id) => {
		const membership = membership_for('view:agent');

		return (
			(await preview_starter_copy(
				db,
				membership.workspace_id,
				factory_id,
			)) ?? null
		);
	},
);

/** Reads a starter again wherever the teams page shows it. */
async function refresh_starter(starter_id?: string) {
	await Promise.all([
		get_factory_starters().refresh(),
		get_starter_overviews().refresh(),
		get_starter_candidates().refresh(),
		starter_id && get_starter_overview(starter_id).refresh(),
	]);
}

/** Saves a factory as it is now as a new starter, named after it. */
export const save_factory_as_starter = command(
	id,
	async (factory_id) => {
		const membership = membership_for('update:agent');

		const starter = found(
			await checked(() =>
				core_save_factory_as_starter(
					db,
					membership.workspace_id,
					factory_id,
					{},
					author(),
				),
			),
		);

		await audit(membership.workspace_id, {
			action: 'factory.starter_created',
			message: `Saved a factory as starter ${starter.name}.`,
			entities: [factory_entity(factory_id, starter.name)],
			data: { starter_id: starter.id, name: starter.name },
		});
		await get_factory(factory_id).refresh();
		await refresh_starter(starter.id);

		return starter;
	},
);

/** Writes a factory as it is now back to the starter it came from. */
export const update_factory_starter = command(
	id,
	async (factory_id) => {
		const membership = membership_for('update:agent');

		const starter = found(
			await checked(() =>
				core_update_starter_from_factory(
					db,
					membership.workspace_id,
					factory_id,
					author(),
				),
			),
		);

		await audit(membership.workspace_id, {
			action: 'factory.starter_updated',
			message: `Updated starter ${starter.name} from a factory.`,
			entities: [factory_entity(factory_id, starter.name)],
			data: {
				starter_id: starter.id,
				name: starter.name,
				content: true,
			},
		});
		await Promise.all([
			refresh_starter(starter.id),
			get_starter_copy_preview(factory_id).refresh(),
		]);

		return starter;
	},
);

export const rename_factory_starter = command(
	v.object({ starter_id: id, name: id, description: v.string() }),
	async ({ starter_id, ...input }) => {
		const membership = membership_for('update:agent');

		found(
			await checked(() =>
				core_rename_factory_starter(
					db,
					membership.workspace_id,
					starter_id,
					input,
					author(),
				),
			),
		);
		await audit(membership.workspace_id, {
			action: 'factory.starter_updated',
			message: `Renamed a starter to ${input.name.trim()}.`,
			entities: [],
			data: { starter_id, name: input.name.trim(), content: false },
		});
		await refresh_starter(starter_id);
	},
);

/** Changes one member of a starter by hand; its role stays. */
export const edit_starter_member = command(
	v.object({
		starter_id: id,
		index: v.pipe(v.number(), v.integer(), v.minValue(0)),
		name: v.string(),
		instructions: v.string(),
		responsibilities: v.string(),
		model_id: v.string(),
		allowed_tools: v.pipe(v.array(v.string()), v.maxLength(20)),
	}),
	async ({ starter_id, ...member }) => {
		const membership = membership_for('update:agent');
		const { workspace_id } = membership;

		const edited = found(
			await checked(() =>
				core_edit_starter_member(
					db,
					workspace_id,
					starter_id,
					member,
					() => list_workspace_models(db, workspace_id),
					author(),
				),
			),
		);

		await audit(workspace_id, {
			action: 'factory.starter_updated',
			message: `Edited ${member.name.trim()} in starter ${edited.starter_name}.`,
			entities: [],
			data: { starter_id, name: edited.starter_name, content: true },
		});
		await refresh_starter(starter_id);
	},
);

/** Sets how rooms run in factories made from a starter. */
export const edit_starter_settings = command(
	v.object({
		starter_id: id,
		conversation_prompt: v.nullable(v.string()),
		turn_limit: v.nullable(v.pipe(v.number(), v.integer())),
		listen: v.boolean(),
	}),
	async ({ starter_id, ...settings }) => {
		const membership = membership_for('update:agent');

		const edited = found(
			await checked(() =>
				core_edit_starter_settings(
					db,
					membership.workspace_id,
					starter_id,
					settings,
					author(),
				),
			),
		);

		await audit(membership.workspace_id, {
			action: 'factory.starter_updated',
			message: `Changed the room settings of starter ${edited.starter_name}.`,
			entities: [],
			data: { starter_id, name: edited.starter_name, content: true },
		});
		await refresh_starter(starter_id);
	},
);

/** Factories created from the starter keep their teams. */
export const delete_factory_starter = command(
	id,
	async (starter_id) => {
		const membership = membership_for('update:agent');

		const name = found(
			await core_delete_factory_starter(
				db,
				membership.workspace_id,
				starter_id,
			),
		);

		await audit(membership.workspace_id, {
			action: 'factory.starter_deleted',
			message: `Deleted starter ${name}.`,
			entities: [],
			data: { starter_id, name },
		});
		await Promise.all([
			get_factory_starters().refresh(),
			get_starter_overviews().refresh(),
		]);
	},
);

const member_schema = v.object({
	role: v.picklist(['lead', 'team_lead', 'member']),
	/** The member's team by name; absent for the factory lead. */
	team: v.optional(
		v.pipe(v.string(), v.maxLength(team_text_limits.name)),
	),
	name: v.string(),
	instructions: v.string(),
	responsibilities: v.string(),
	model_id: v.string(),
	allowed_tools: v.pipe(v.array(v.string()), v.maxLength(20)),
});

/** A new starter from scratch: a copy of the default team's members. */
export const create_starter = command(
	v.object({ name: v.string(), description: v.string() }),
	async (input) => {
		const { workspace_id } = membership_for('update:agent');

		const created = await checked(() =>
			core_create_starter(db, workspace_id, input, author()),
		);

		await audit(workspace_id, {
			action: 'factory.starter_created',
			message: `Created starter ${created.name} from the default team.`,
			entities: [],
			data: { starter_id: created.id, name: created.name },
		});
		await refresh_starter(created.id);

		return created;
	},
);

/**
 * Replaces a starter's teams and who is in them: a team or member
 * added, removed, renamed or moved, or a new lead. A member's `team` is
 * a team's name. Refused over a starter written since the page
 * read it (`updated_at`).
 */
export const edit_starter_team = command(
	v.object({
		starter_id: id,
		updated_at: id,
		reason: v.pipe(v.string(), v.maxLength(200)),
		teams: v.pipe(
			v.array(
				v.object({
					name: v.pipe(
						v.string(),
						v.maxLength(team_text_limits.name),
					),
					purpose: v.pipe(
						v.string(),
						v.maxLength(team_text_limits.purpose),
					),
				}),
			),
			v.minLength(1),
			v.maxLength(factory_max_teams),
		),
		members: v.pipe(
			v.array(member_schema),
			v.maxLength(factory_max_agents),
		),
	}),
	async ({ starter_id, ...input }) => {
		const { workspace_id } = membership_for('update:agent');

		const edited = found(
			await checked(() =>
				core_edit_starter_team(
					db,
					workspace_id,
					starter_id,
					input,
					() => list_workspace_models(db, workspace_id),
					author(),
				),
			),
		);

		await audit(workspace_id, {
			action: 'factory.starter_updated',
			message: `${input.reason.trim() || 'Edited the team'} in starter ${edited.starter_name}.`,
			entities: [],
			data: { starter_id, name: edited.starter_name, content: true },
		});
		await refresh_starter(starter_id);
	},
);

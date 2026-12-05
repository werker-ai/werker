import { get_factory } from '#lib/remote/factories.remote.js';
import { audit } from '#lib/server/audit.js';
import {
	checked,
	found,
	membership_for,
} from '#lib/server/auth/guards.js';
import { author } from '#lib/server/author.js';
import { db } from '#lib/server/db.js';
import { command } from '$app/server';
import {
	edit_factory_teams as core_edit_factory_teams,
	remove_factory_member as core_remove_factory_member,
} from '@werkerai/core';
import { factory_max_teams } from '@werkerai/domain';
import {
	factory_max_agents,
	member_tool_names,
	team_limits,
	team_text_limits,
} from '@werkerai/rules';
import * as v from 'valibot';

const id = v.pipe(v.string(), v.minLength(1));
const role = v.picklist(['lead', 'team_lead', 'member']);
const team_index = v.pipe(v.number(), v.integer(), v.minValue(0));

const team_schema = v.object({
	id: v.nullable(id),
	name: v.pipe(v.string(), v.maxLength(team_text_limits.name)),
	purpose: v.pipe(v.string(), v.maxLength(team_text_limits.purpose)),
});

const member_schema = v.union([
	v.object({
		agent_id: id,
		role,
		team: v.nullable(team_index),
	}),
	v.object({
		agent_id: v.null(),
		role,
		team: team_index,
		name: v.pipe(v.string(), v.maxLength(team_limits.name)),
		instructions: v.pipe(
			v.string(),
			v.maxLength(team_limits.instructions),
		),
		responsibilities: v.pipe(
			v.string(),
			v.maxLength(team_limits.responsibilities),
		),
		model_id: v.pipe(v.string(), v.maxLength(200)),
		allowed_tools: v.pipe(
			v.array(v.picklist(member_tool_names)),
			v.maxLength(20),
		),
	}),
]);

/**
 * Saves a factory's teams and who is in them, as the Teams page left
 * them. `team` is an index into `teams` (null only for the factory
 * lead); a team with `id` null is created and one not listed is
 * removed; a member with `agent_id` null is created. Every member
 * must be listed. The first problem is the error the page shows.
 */
export const edit_factory_teams = command(
	v.object({
		factory_id: id,
		reason: v.pipe(v.string(), v.maxLength(200)),
		teams: v.pipe(
			v.array(team_schema),
			v.minLength(1),
			v.maxLength(factory_max_teams),
		),
		members: v.pipe(
			v.array(member_schema),
			v.maxLength(factory_max_agents),
		),
	}),
	async ({ factory_id, ...input }) => {
		const membership = membership_for('update:agent');

		const edited = found(
			await checked(() =>
				core_edit_factory_teams(
					db,
					membership.workspace_id,
					factory_id,
					input,
					author(),
				),
			),
		);

		await audit(membership.workspace_id, {
			action: 'factory.teams_changed',
			message: `${input.reason.trim() || 'Edited the teams'} in factory ${edited.name}.`,
			entities: [
				{
					type: 'factory',
					id: factory_id,
					label: edited.name,
					role: 'primary',
				},
			],
			data: {
				teams: input.teams.length,
				members: input.members.length,
				added: input.members.filter(
					(member) => member.agent_id === null,
				).length,
			},
		});
		await get_factory(factory_id).refresh();
	},
);

/**
 * Removes a member from a factory. Its messages and turns stay under
 * its name (`factory.former_members`). Refused for a lead, while the
 * team is working, or when its team would no longer stand.
 */
export const remove_factory_member = command(
	v.object({ factory_id: id, agent_id: id }),
	async ({ factory_id, agent_id }) => {
		const membership = membership_for('update:agent');

		const removed = found(
			await checked(() =>
				core_remove_factory_member(
					db,
					membership.workspace_id,
					factory_id,
					agent_id,
					author(),
				),
			),
		);

		await audit(membership.workspace_id, {
			action: 'factory.member_removed',
			message: `Removed ${removed.member_name} from ${removed.factory_name}.`,
			entities: [
				{
					type: 'factory',
					id: factory_id,
					label: removed.factory_name,
					role: 'primary',
				},
				{
					type: 'agent',
					id: agent_id,
					label: removed.member_name,
					role: 'related',
				},
			],
			data: { factory_id, agent_id },
		});
		await get_factory(factory_id).refresh();

		return removed;
	},
);

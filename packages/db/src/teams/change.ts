import type {
	ChangeAuthor,
	FactoryTeamPlan,
	FactoryTeamPlanMember,
} from '@werkerai/domain';
import type { Db, Queryable } from '../client/client.ts';
import {
	save_team,
	type TeamsEdit,
	type TeamsEditMember,
} from './edit.ts';

/**
 * Applying a proposed change to a factory's live rows
 * (apps/site/src/content/docs/engineering/factory-rooms.md "Changing the team by asking"). The plan was
 * matched to the factory by `plan_factory_change` in @werkerai/rules
 * from the factory as it was read; it is applied only while the
 * factory is as it was when the change was asked, so that read still
 * holds. It is written as the board's edits are (`save_team`).
 */

/** A plan's member as an edit: the member it names, rewritten, or a new one. */
function edit_member(member: FactoryTeamPlanMember): TeamsEditMember {
	const fields = {
		agent: { name: member.name, instructions: member.instructions },
		responsibilities: member.responsibilities,
		model_id: member.model_id,
		allowed_tools: member.allowed_tools,
		sandbox_image: member.sandbox_image,
	};

	return member.agent_id
		? {
				agent_id: member.agent_id,
				role: member.role,
				team: member.team,
				fields,
			}
		: {
				agent_id: null,
				role: member.role,
				team: member.team ?? 0,
				...fields,
			};
}

/** A plan as the edit `save_team` writes. */
const plan_edit = (plan: FactoryTeamPlan): TeamsEdit => ({
	teams: plan.teams,
	members: plan.members.map(edit_member),
	removed: plan.removed,
	room: {
		conversation_prompt: plan.conversation_prompt,
		turn_limit: plan.turn_limit,
		listen: plan.listen,
	},
});

/** The change being applied, locked with its factory. */
async function lock_change(client: Queryable, change_id: string) {
	const { rows } = await client.query<{
		factory_id: string;
		factory_name: string;
		run_id: string | null;
		request: string;
		proposed: boolean;
		decided: boolean;
		stale: boolean;
	}>(
		`SELECT f.id AS factory_id, f.name AS factory_name, c.run_id, c.request,
		        c.proposal IS NOT NULL AS proposed,
		        (c.applied_at IS NOT NULL OR c.discarded_at IS NOT NULL) AS decided,
		        c.base_updated_at IS DISTINCT FROM f.updated_at AS stale
		 FROM starter_changes c JOIN factories f ON f.id = c.factory_id
		 WHERE c.id = $1 FOR UPDATE OF c, f`,
		[change_id],
	);

	return rows[0];
}

/**
 * Writes a waiting proposal to its factory in one transaction
 * (`save_team`), with one version of the factory and of each member's
 * agent recorded with the request as the reason and the run that
 * proposed it. Changes apply to the next turns.
 *
 * Refused when nothing is waiting, the factory changed after it was
 * asked, or the team has work in progress. Undefined when the change
 * is not the workspace's or not a factory's.
 */
export function apply_factory_change(
	db: Db,
	workspace_id: string,
	change_id: string,
	plan: FactoryTeamPlan,
	by?: ChangeAuthor,
) {
	return db.with_workspace(workspace_id, async (client) => {
		const row = await lock_change(client, change_id);

		if (!row) return undefined;

		if (!row.proposed || row.decided)
			throw new TypeError('There is no proposed change to apply.');

		if (row.stale)
			throw new TypeError(
				'The factory changed after this was proposed. Ask again.',
			);

		await save_team(
			client,
			workspace_id,
			row.factory_id,
			plan_edit(plan),
			{
				by: {
					source: by?.source ?? 'system',
					actor_user_id: by?.actor_user_id ?? null,
					actor_label: by?.actor_label ?? null,
					reason: row.request,
					run_id: row.run_id,
				},
				applying: change_id,
			},
		);
		await client.query(
			'UPDATE starter_changes SET applied_at = clock_timestamp() WHERE id = $1',
			[change_id],
		);

		return {
			factory_id: row.factory_id,
			factory_name: row.factory_name,
		};
	});
}

import {
	get_default_starter,
	get_factory_starter,
	insert_factory_starter,
	update_factory_starter_content,
	type Db,
} from '@werkerai/db';
import type {
	ChangeAuthor,
	FactoryStarterMember,
	FactoryStarterTeam,
	WorkspaceModels,
} from '@werkerai/domain';
import {
	factory_text_limits,
	starter_proposal_problems,
} from '@werkerai/rules';
import { starter_offer, with_reason } from '../factory-starters.ts';
import { is_id } from '../ids.ts';

/**
 * Building a team by hand: a new starter from the default team, and
 * changes to who is in a starter's team (apps/site/src/content/docs/engineering/ui.md "Starters").
 */

/**
 * A new starter from scratch: a copy of the workspace's default team as
 * it is now. Recorded as its version 1.
 */
export async function create_starter(
	db: Db,
	workspace_id: string,
	input: { name: string; description: string },
	by?: ChangeAuthor,
) {
	const name = input.name.trim();

	if (!name) throw new TypeError('A team needs a name.');

	if (
		name.length > factory_text_limits.name ||
		input.description.length > factory_text_limits.description
	)
		throw new TypeError('The name or description is too long.');

	const { teams, members, conversation_prompt, turn_limit, listen } =
		await get_default_starter(db, workspace_id);

	const id = await insert_factory_starter(
		db,
		workspace_id,
		{
			name,
			description: input.description.trim(),
			content: {
				teams,
				members,
				conversation_prompt,
				turn_limit,
				listen,
			},
		},
		with_reason(by, 'Created from the default team'),
	);

	return { id, name };
}

/**
 * Replaces a starter's teams and who is in them: teams added, renamed
 * or removed, members added, removed, moved or reordered, or a new
 * lead, as the page made them from the starter it read (`updated_at`).
 * The rules of a starter apply (`starter_proposal_problems`, which
 * includes `team_plan_problems`): one factory lead, teams within their
 * limits, each member in one of them, different names, models the
 * workspace offers or the member's own, and tools the workspace has or
 * the team has now. A member's `team` is a team's name; the factory lead
 * has none. A starter written since is not overwritten. Undefined when
 * there is no such starter.
 */
export async function edit_starter_team(
	db: Db,
	workspace_id: string,
	starter_id: string,
	input: {
		teams: readonly FactoryStarterTeam[];
		members: readonly FactoryStarterMember[];
		updated_at: string;
		/** What changed, in a few words, for the change log. */
		reason: string;
	},
	get_models: () => Promise<WorkspaceModels>,
	by?: ChangeAuthor,
) {
	const starter = is_id(starter_id)
		? await get_factory_starter(db, workspace_id, starter_id)
		: undefined;

	if (!starter) return undefined;

	const teams = input.teams.map((team) => ({
		name: team.name.trim(),
		purpose: team.purpose.trim(),
	}));

	const members = input.members.map((member) => {
		const saved: FactoryStarterMember = {
			role: member.role,
			name: member.name.trim(),
			instructions: member.instructions.trim(),
			responsibilities: member.responsibilities.trim(),
			model_id: member.model_id.trim(),
			allowed_tools: [...new Set(member.allowed_tools)],
		};

		const team = member.team?.trim();

		// The factory lead is in no team.
		if (member.role !== 'lead' && team) saved.team = team;

		return saved;
	});

	const offer = await starter_offer(db, workspace_id, get_models);

	const [problem] = starter_proposal_problems(
		{ ...starter, turn_limit: null },
		{ ...starter, teams, members, turn_limit: null },
		{
			models: offer.models,
			tools: [
				...new Set([
					...offer.tools,
					...starter.members.flatMap((each) => each.allowed_tools),
				]),
			],
		},
	);

	if (problem) throw new TypeError(problem);

	const written = await update_factory_starter_content(
		db,
		workspace_id,
		starter.id,
		{ ...starter, teams, members },
		with_reason(
			by,
			input.reason.trim().slice(0, 200) || 'Edited the team',
		),
		input.updated_at,
	);

	if (!written)
		throw new TypeError(
			'The starter changed while you edited it. Open it again and redo the edit.',
		);

	return { starter_id: starter.id, starter_name: starter.name };
}

import {
	get_factory_starter,
	insert_factory_starter,
	list_factory_presets,
	update_factory_starter_content,
	type Db,
} from '@werkerai/db';
import type {
	ChangeAuthor,
	FactoryStarterMember,
	FactoryStarterTeam,
	TenantModels,
} from '@werkerai/domain';
import {
	factory_text_limits,
	presets_content,
	starter_proposal_problems,
} from '@werkerai/rules';
import { starter_offer, with_reason } from '../factory-starters.ts';
import { is_id } from '../ids.ts';

/**
 * Building a team by hand: a new starter from the role presets, and
 * changes to who is in a starter's team (docs/ui.md "Starters").
 */

/**
 * A new starter from scratch: a lead and one specialist, each as the
 * tenant's role preset has them now. Recorded as its version 1.
 */
export async function create_starter(
	db: Db,
	tenant_id: string,
	input: { name: string; description: string },
	get_models: () => Promise<TenantModels>,
	by?: ChangeAuthor,
) {
	const name = input.name.trim();

	if (!name) throw new TypeError('A team needs a name.');

	if (
		name.length > factory_text_limits.name ||
		input.description.length > factory_text_limits.description
	)
		throw new TypeError('The name or description is too long.');

	const [presets, offer] = await Promise.all([
		list_factory_presets(db, tenant_id),
		starter_offer(db, tenant_id, get_models),
	]);

	const id = await insert_factory_starter(
		db,
		tenant_id,
		{
			name,
			description: input.description.trim(),
			content: presets_content(presets, offer),
		},
		with_reason(by, 'Created from the role presets'),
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
 * tenant offers or the member's own, and tools the tenant has or the
 * team has now. A member's `team` is a team's name; the factory lead
 * has none. A starter written since is not overwritten. Undefined when
 * there is no such starter.
 */
export async function edit_starter_team(
	db: Db,
	tenant_id: string,
	starter_id: string,
	input: {
		teams: readonly FactoryStarterTeam[];
		members: readonly FactoryStarterMember[];
		updated_at: string;
		/** What changed, in a few words, for the change log. */
		reason: string;
	},
	get_models: () => Promise<TenantModels>,
	by?: ChangeAuthor,
) {
	const starter = is_id(starter_id)
		? await get_factory_starter(db, tenant_id, starter_id)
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

	const offer = await starter_offer(db, tenant_id, get_models);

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
		tenant_id,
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

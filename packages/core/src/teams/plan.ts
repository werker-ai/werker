import type { TeamsEdit } from '@werkerai/db';
import {
	factory_max_teams,
	type Factory,
	type FactoryRole,
} from '@werkerai/domain';
import { team_limits, team_plan_problems } from '@werkerai/rules';

/** One team of a factory as the Teams page leaves it. */
export type FactoryTeamsInputTeam = {
	/** Null for a new team. */
	id: string | null;
	name: string;
	purpose: string;
};

/**
 * One member as the Teams page leaves it: an existing member by its
 * agent, or a new one written out in full. `team` is an index into the
 * input's teams; null only for the factory lead.
 */
export type FactoryTeamsInputMember =
	| { agent_id: string; role: FactoryRole; team: number | null }
	| {
			agent_id: null;
			role: FactoryRole;
			team: number;
			name: string;
			instructions: string;
			responsibilities: string;
			model_id: string;
			allowed_tools: readonly string[];
	  };

/** A factory's teams and who is in them, as `edit_factory_teams` takes them. */
export type FactoryTeamsInput = {
	/** What changed, in a few words, for the change log. */
	reason: string;
	teams: readonly FactoryTeamsInputTeam[];
	members: readonly FactoryTeamsInputMember[];
};

const member_tools: readonly string[] = ['shell', 'classify'];

/** Why a new member cannot be created, as a sentence; null when it can. */
function new_member_problem(
	member: Extract<FactoryTeamsInputMember, { agent_id: null }>,
) {
	const who = member.name.trim() || 'A new member';

	if (
		!member.name.trim() ||
		!member.instructions.trim() ||
		!member.responsibilities.trim() ||
		!member.model_id.trim()
	)
		return `${who} needs a name, instructions, responsibilities and a model.`;

	for (const part of [
		'name',
		'responsibilities',
		'instructions',
	] as const)
		if (member[part].trim().length > team_limits[part])
			return `${who}'s ${part} is longer than ${team_limits[part]} characters.`;

	if (
		member.allowed_tools.some((tool) => !member_tools.includes(tool))
	)
		return 'Allowed tools must be supported tool names.';

	return null;
}

/** The input's teams, trimmed. */
const settled_teams = (input: FactoryTeamsInput) =>
	input.teams.map((team) => ({
		id: team.id,
		name: team.name.trim(),
		purpose: team.purpose.trim(),
	}));

/**
 * Why the input cannot be the factory's teams, as sentences a person
 * can act on; empty when it can. Every member of the factory stays (a
 * member is not removed here), each once; teams are the factory's own
 * or new; each member in one of them (none for the factory lead); new
 * members written out within the limits; different names; and the
 * teams within `team_plan_problems`'s limits.
 */
export function factory_teams_problems(
	factory: Factory,
	input: FactoryTeamsInput,
): string[] {
	const teams = settled_teams(input);

	const named = input.members.flatMap((member) =>
		member.agent_id === null ? [] : [member.agent_id],
	);

	const missing = factory.members.filter(
		(member) => !named.includes(member.agent_id),
	);

	if (missing.length)
		return [
			`Members are not removed here: keep ${missing.map((member) => member.name).join(', ')} in a team.`,
		];

	if (new Set(named).size !== named.length)
		return ['A member is in the edit twice.'];

	if (
		named.some(
			(agent_id) =>
				!factory.members.some(
					(member) => member.agent_id === agent_id,
				),
		)
	)
		return ['A member in this edit is not one of the factory’s.'];

	if (
		teams.some(
			(team) =>
				team.id !== null &&
				!factory.teams.some((each) => each.id === team.id),
		)
	)
		return ['A team in this edit is not one of the factory’s.'];

	if (teams.length > factory_max_teams || !teams.length)
		return [`A factory has from 1 to ${factory_max_teams} teams.`];

	const placed = input.members.every((member) =>
		member.role === 'lead'
			? member.team === null
			: Number.isInteger(member.team) &&
				member.team !== null &&
				member.team >= 0 &&
				member.team < teams.length,
	);

	if (!placed)
		return [
			'Each member needs one of the teams, and the factory lead none.',
		];

	const name_of = (member: FactoryTeamsInputMember) =>
		member.agent_id === null
			? member.name.trim()
			: (factory.members.find(
					(each) => each.agent_id === member.agent_id,
				)?.name ?? '');

	const names = input.members.map((member) =>
		name_of(member).toLowerCase(),
	);

	return [
		...input.members.flatMap((member) => {
			const problem =
				member.agent_id === null ? new_member_problem(member) : null;

			return problem ? [problem] : [];
		}),
		...(new Set(names).size === names.length
			? []
			: ['Give each member a different name.']),
		...team_plan_problems({
			teams,
			members: input.members.map((member) => ({
				name: name_of(member),
				role: member.role,
				team: teams[member.team ?? 0]?.name ?? '',
			})),
		}),
	];
}

/** The input as `update_factory_teams` saves it: trimmed, tools once. */
export function settle_factory_teams(
	input: FactoryTeamsInput,
): TeamsEdit {
	return {
		teams: settled_teams(input),
		members: input.members.map((member) =>
			member.agent_id === null
				? {
						agent_id: null,
						role: member.role,
						team: member.team,
						agent: {
							name: member.name.trim(),
							instructions: member.instructions.trim(),
						},
						responsibilities: member.responsibilities.trim(),
						model_id: member.model_id.trim(),
						allowed_tools: [...new Set(member.allowed_tools)],
					}
				: {
						agent_id: member.agent_id,
						role: member.role,
						team: member.role === 'lead' ? null : member.team,
					},
		),
	};
}

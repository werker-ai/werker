import {
	factory_default_team_name,
	type Factory,
	type FactoryMemberInput,
	type FactoryStarterContent,
	type FactoryStarterMember,
	type FactoryStarterTeam,
} from '@werkerai/domain';
import { team_plan_problems } from './teams/limits.ts';

/**
 * What a starter saves of a factory as it is now: each member's role,
 * name, instructions, responsibilities, model and allowed tools, and
 * the room settings. The lead comes first.
 */
export function starter_content(
	factory: Factory,
): FactoryStarterContent {
	const team_name = (team_id: string | null) =>
		factory.teams.find((team) => team.id === team_id)?.name;

	const members = factory.members.map((member) => {
		const saved: FactoryStarterMember = {
			role: member.role,
			name: member.name,
			instructions: member.instructions,
			responsibilities: member.responsibilities,
			model_id: member.model_id,
			allowed_tools: [...member.allowed_tools],
		};

		const team = team_name(member.team_id);

		// The factory lead is in no team.
		if (member.role !== 'lead' && team) saved.team = team;

		return saved;
	});

	return {
		teams: factory.teams.map(({ name, purpose }) => ({
			name,
			purpose,
		})),
		members: [
			...members.filter((member) => member.role === 'lead'),
			...members.filter((member) => member.role !== 'lead'),
		],
		conversation_prompt: factory.conversation_prompt,
		turn_limit: factory.turn_limit,
		listen: factory.listen,
	};
}

/** A starter's teams: its own, or one team for content saved before teams. */
export const starter_teams = (content: {
	readonly teams?: readonly FactoryStarterTeam[] | undefined;
}): FactoryStarterTeam[] =>
	content.teams?.length
		? content.teams.map(({ name, purpose }) => ({ name, purpose }))
		: [{ name: factory_default_team_name, purpose: '' }];

/** What the starter sentence below already says. */
const said_by_starter = new Set([
	'A factory needs exactly one factory lead.',
	'The team needs at least one member besides the lead.',
]);

/**
 * Why a starter's members and teams cannot make a factory; empty when
 * they can. Without `teams`, one team. The teams' limits are
 * `team_plan_problems`'s.
 */
export function starter_problems(
	members: readonly FactoryStarterMember[],
	teams?: readonly FactoryStarterTeam[],
): string[] {
	const problems: string[] = [];

	const unled =
		members.filter((member) => member.role === 'lead').length !== 1 ||
		members.length < 2;

	if (unled)
		problems.push(
			'A starter needs one lead and at least one member.',
		);

	if (
		members.some(
			(member) =>
				!member.name.trim() ||
				!member.instructions.trim() ||
				!member.responsibilities.trim(),
		)
	)
		problems.push(
			'Each member of a starter needs a name, instructions and responsibilities.',
		);

	const team_problems = team_plan_problems({
		teams: starter_teams({ teams }),
		members,
	});

	return [
		...problems,
		...team_problems.filter(
			(problem) => !(unled && said_by_starter.has(problem)),
		),
	];
}

/** What a tenant offers a new factory when it is created. */
export type StarterOffer = {
	/** IDs of the models a run in the tenant can use, in offered order. */
	readonly models: readonly string[];
	/** Names of the member tools the tenant's setup has. */
	readonly tools: readonly string[];
	/** A model picked for the whole team, instead of each member's own. */
	readonly model_id?: string;
};

/**
 * A starter's members as a new factory is given them. A starter can
 * outlive a model or a tool, so each member is checked against what
 * the tenant offers now:
 *
 * - a model the tenant no longer offers becomes the first it does, as
 *   a role preset's does (empty when it offers none);
 * - a tool the tenant does not have is dropped, never granted.
 */
export function resolve_starter_members(
	members: readonly FactoryStarterMember[],
	offer: StarterOffer,
	/** The starter's teams; a member's team becomes its index in them. */
	teams: readonly { name: string }[] = [],
): FactoryMemberInput[] {
	const team_index = (member: FactoryStarterMember) =>
		Math.max(
			0,
			teams.findIndex(
				(team) =>
					team.name.trim().toLowerCase() ===
					(member.team ?? '').trim().toLowerCase(),
			),
		);

	return members.map((member) => ({
		agent: { name: member.name, instructions: member.instructions },
		role: member.role,
		team: team_index(member),
		responsibilities: member.responsibilities,
		model_id:
			offer.model_id ||
			(offer.models.includes(member.model_id)
				? member.model_id
				: (offer.models[0] ?? '')),
		allowed_tools: [...new Set(member.allowed_tools)].filter((tool) =>
			offer.tools.includes(tool),
		),
	}));
}

/**
 * What a starter saved from a factory says it is for: the first
 * paragraph of the factory's description, as the factory page's
 * purpose line shows it. The rest (members, scope, deliverables) is
 * the factory's own brief, not the starter's.
 */
export function starter_purpose(description: string) {
	return (
		description
			.split(/\n\s*\n/)
			.map((part) => part.trim())
			.find(Boolean) ?? ''
	);
}

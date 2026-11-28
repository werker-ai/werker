import {
	factory_default_team_name,
	factory_max_team_members,
	factory_max_teams,
	type FactoryRole,
	type FactoryStarterTeam,
} from '@werkerai/domain';
import { mention_handle, reserved_handles } from './shape.ts';

/**
 * The limits of a factory's teams, as the editor, a proposal, the team
 * writer and the server all check them. A plan names teams by name, as
 * a starter does; a member without a team is in the first.
 */

export type PlanMember = {
	readonly name: string;
	readonly role: FactoryRole;
	readonly team?: string | undefined;
};

export type TeamPlan = {
	readonly teams: readonly FactoryStarterTeam[];
	readonly members: readonly PlanMember[];
};

/** The longest a team's name and purpose may be, in characters. */
export const team_text_limits = { name: 40, purpose: 200 } as const;

/** The team a plan's member is in: its own, or the first. */
export const plan_team = (plan: TeamPlan, member: PlanMember) =>
	member.team ?? plan.teams[0]?.name ?? factory_default_team_name;

/** The team lead, then the members, of one team of a plan. */
export function plan_team_members(plan: TeamPlan, team: string) {
	const key = team.trim().toLowerCase();

	const of_team = plan.members.filter(
		(member) =>
			member.role !== 'lead' &&
			plan_team(plan, member).trim().toLowerCase() === key,
	);

	return {
		leads: of_team.filter((member) => member.role === 'team_lead'),
		members: of_team.filter((member) => member.role === 'member'),
	};
}

/** Why a plan's teams' names cannot stand, as sentences. */
function name_problems(plan: TeamPlan) {
	const problems: string[] = [];
	const seen = new Set<string>();

	const member_handles = new Set(
		plan.members.map((member) => mention_handle(member.name)),
	);

	for (const team of plan.teams) {
		const name = team.name.trim();
		const handle = mention_handle(name);

		if (!name) problems.push('Each team needs a name.');
		else if (name.length > team_text_limits.name)
			problems.push(
				`The team name "${name}" is longer than ${team_text_limits.name} characters.`,
			);
		else if (seen.has(handle))
			problems.push(
				`Two teams are called "${name}": give each its own name.`,
			);
		else if (reserved_handles.some((reserved) => reserved === handle))
			problems.push(
				`A team cannot be called "${name}": @${handle} already means something in a room.`,
			);
		else if (plan.teams.length > 1 && member_handles.has(handle))
			problems.push(
				`The team "${name}" has the same name as a member, so @${handle} would mean both: rename one.`,
			);

		if (team.purpose.trim().length > team_text_limits.purpose)
			problems.push(
				`${name || 'A team'}'s purpose is longer than ${team_text_limits.purpose} characters.`,
			);

		seen.add(handle);
	}

	return problems;
}

/** Why one team of a plan with several cannot stand, as sentences. */
function team_problems(
	plan: TeamPlan,
	team: string,
	several: boolean,
) {
	const { leads, members } = plan_team_members(plan, team);
	const problems: string[] = [];

	if (!several && leads.length)
		problems.push(
			`With one team the factory lead leads it, so ${leads[0]!.name} cannot be a team lead: make it a member or add a second team.`,
		);

	if (several && leads.length === 0)
		problems.push(
			`${team} needs a lead: make one of its members its lead.`,
		);

	if (several && leads.length > 1)
		problems.push(
			`${team} has ${leads.length} leads; a team has one.`,
		);

	if (members.length > factory_max_team_members)
		problems.push(
			`${team} has ${members.length} members; a team has at most ${factory_max_team_members} besides its lead. Move one to another team or remove it.`,
		);

	// A member placed wrongly (a team lead, or in a team the plan does
	// not have) is told so on its own: the team is not also empty.
	if (
		!several &&
		!plan.members.some((member) => member.role !== 'lead')
	)
		problems.push(
			'The team needs at least one member besides the lead.',
		);

	return problems;
}

/**
 * Why a plan cannot make a factory's teams, as sentences a person or a
 * model can act on; empty when it can. One factory lead; one to
 * `factory_max_teams` teams with different names; with one team the
 * factory lead leads it and it has at least one member; with more each
 * has exactly one team lead; at most `factory_max_team_members` members
 * besides the lead in a team; every member in a team the plan has.
 */
export function team_plan_problems(plan: TeamPlan): string[] {
	const problems: string[] = [];
	const several = plan.teams.length > 1;

	if (
		plan.members.filter((member) => member.role === 'lead').length !==
		1
	)
		problems.push('A factory needs exactly one factory lead.');

	if (!plan.teams.length)
		problems.push('A factory needs at least one team.');

	if (plan.teams.length > factory_max_teams)
		problems.push(
			`A factory has at most ${factory_max_teams} teams; this has ${plan.teams.length}. Merge or remove one.`,
		);

	problems.push(...name_problems(plan));

	const names = new Set(
		plan.teams.map((team) => team.name.trim().toLowerCase()),
	);

	for (const member of plan.members)
		if (
			member.role !== 'lead' &&
			!names.has(plan_team(plan, member).trim().toLowerCase())
		)
			problems.push(
				`${member.name} is in a team the factory does not have: ${plan_team(plan, member)}.`,
			);

	for (const team of plan.teams)
		problems.push(...team_problems(plan, team.name.trim(), several));

	return [...new Set(problems)];
}

/** The most agents a factory can have: its lead and full teams. */
export const factory_max_agents =
	1 + factory_max_teams * (1 + factory_max_team_members);

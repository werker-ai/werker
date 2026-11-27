import {
	factory_max_specialists,
	factory_max_team_members,
	factory_max_teams,
	tools as registry_tools,
	type FactoryMember,
	type FactoryMemberInput,
	type FactoryStarterTeam,
	type TeamDraft,
	type TeamMemberDraft,
	type TeamSeat,
	type TeamSetupContext,
} from '@werkerai/domain';
import {
	team_plan_problems,
	type PlanMember,
} from './teams/limits.ts';

/** The longest each part of a generated member may be, in characters. */
export const team_limits = {
	name: 80,
	responsibilities: 600,
	instructions: 6000,
} as const;

/**
 * Whether a new factory's members are the default team as the dialog
 * first shows it: the lead preset and one specialist preset, neither
 * written out or copied from a saved agent.
 */
export function is_default_team(
	members: readonly FactoryMemberInput[],
) {
	const preset = (role: 'lead' | 'member', id: string) =>
		members.some(
			(member) =>
				member.role === role &&
				member.agent_id === id &&
				!member.agent,
		);

	return (
		members.length === 2 &&
		preset('lead', 'preset:lead') &&
		preset('member', 'preset:member')
	);
}

/**
 * Whether a factory's team is written from its brief when it is
 * created: only when the app asks for it, there is a brief, no starter
 * was chosen and the person left the team as the default. A team they
 * set up in the dialog, or a starter's, is kept as it is.
 */
export function specialises_at_creation(request: {
	specialise?: boolean | undefined;
	description: string;
	starter_id?: string | undefined;
	members?: readonly FactoryMemberInput[] | undefined;
}) {
	return (
		request.specialise === true &&
		request.starter_id === undefined &&
		request.description.trim() !== '' &&
		is_default_team(request.members ?? [])
	);
}

/**
 * How many specialists a team written from a brief may have: never
 * fewer than it has now, as a member is not removed, and at most
 * `factory_max_specialists` unless it already has more.
 */
export function team_bounds(specialists: number) {
	return {
		min: Math.max(1, specialists),
		max: Math.max(factory_max_specialists, specialists),
	};
}

/**
 * The tools a factory member can be allowed that the tenant's setup
 * really has: the shell with a sandbox, and each other one that a run
 * is given.
 */
export function member_tools_offered(
	given: readonly string[],
	sandbox: boolean,
) {
	return Object.entries(registry_tools)
		.filter(([, tool]) => 'member_selectable' in tool)
		.map(([name]) => name)
		.filter((name) =>
			name === 'shell' ? sandbox : given.includes(name),
		);
}

/**
 * What the team generator works from. Each member keeps its place and
 * its model; its tools can only be narrowed from those it has now that
 * the tenant still offers. A specialist added beyond those gets, at
 * most, the specialist preset's tools the tenant offers (every offered
 * tool when the preset names none). With two or more teams now, the
 * context has them, and each seat its role and team.
 */
export function team_setup_context(input: {
	factory_name: string;
	brief: string;
	/** The factory's members as they are now, in their places. */
	members: readonly (Pick<
		FactoryMember,
		| 'role'
		| 'name'
		| 'responsibilities'
		| 'instructions'
		| 'allowed_tools'
	> & { team_id?: string | null })[];
	/** The factory's teams now, in order; absent means one. */
	teams?: readonly (FactoryStarterTeam & { id: string })[];
	/** Member tools the tenant's setup has now. */
	offered: readonly string[];
	/** The specialist preset's tools; null when it names none. */
	preset_tools: readonly string[] | null;
}): TeamSetupContext | undefined {
	const teams = input.teams ?? [];
	const several = teams.length > 1;

	const seat = (member: (typeof input.members)[number]): TeamSeat => {
		const placed: TeamSeat = {
			name: member.name,
			responsibilities: member.responsibilities,
			instructions: member.instructions,
			tools: member.allowed_tools.filter((tool) =>
				input.offered.includes(tool),
			),
		};

		const team = teams.find((item) => item.id === member.team_id);

		if (several && member.role !== 'lead') {
			placed.role =
				member.role === 'team_lead' ? 'team_lead' : 'member';

			if (team) placed.team = team.name;
		}

		return placed;
	};

	const lead = input.members.find((member) => member.role === 'lead');

	if (!lead) return undefined;

	const specialists = input.members.filter(
		(member) => member.role !== 'lead',
	);

	const bounds = team_bounds(specialists.length);

	return {
		factory_name: input.factory_name,
		brief: input.brief.trim(),
		lead: seat(lead),
		specialists: specialists.map(seat),
		added_tools: input.offered.filter(
			(tool) => input.preset_tools?.includes(tool) ?? true,
		),
		min_specialists: bounds.min,
		max_specialists: bounds.max,
		...(several && {
			teams: teams.map(({ name, purpose }) => ({ name, purpose })),
		}),
	};
}

/** One member of a draft besides the factory lead, in its place. */
export type DraftPlace = {
	member: TeamMemberDraft;
	role: 'team_lead' | 'member';
	/** Its team's index in the draft's teams; 0 with one team. */
	team: number;
};

/** Whether a draft splits the work into teams. */
export const drafts_teams = (draft: TeamDraft) =>
	(draft.teams?.length ?? 0) > 0;

/**
 * The members of a draft besides the factory lead, in the places they
 * take: one team's specialists, or each team's lead and then its
 * members, team by team.
 */
export function draft_places(draft: TeamDraft): DraftPlace[] {
	if (!drafts_teams(draft))
		return draft.specialists.map((member) => ({
			member,
			role: 'member',
			team: 0,
		}));

	return (draft.teams ?? []).flatMap((team, index) => [
		{ member: team.lead, role: 'team_lead' as const, team: index },
		...team.members.map((member) => ({
			member,
			role: 'member' as const,
			team: index,
		})),
	]);
}

/**
 * The draft with each member replaced by `change(member, place)`:
 * place 0 is the factory lead, then each place `draft_places` gives.
 */
export function map_draft(
	draft: TeamDraft,
	change: (member: TeamMemberDraft, place: number) => TeamMemberDraft,
): TeamDraft {
	if (!drafts_teams(draft))
		return {
			lead: change(draft.lead, 0),
			specialists: draft.specialists.map((member, index) =>
				change(member, index + 1),
			),
		};

	let place = 0;
	const next = () => (place += 1);

	return {
		lead: change(draft.lead, 0),
		specialists: [],
		teams: (draft.teams ?? []).map((team) => ({
			name: team.name,
			purpose: team.purpose,
			lead: change(team.lead, next()),
			members: team.members.map((member) => change(member, next())),
		})),
	};
}

/** The tools the specialist at `index` may have: its own, or an added one's. */
export function specialist_tools(
	context: TeamSetupContext,
	index: number,
): readonly string[] {
	return context.specialists[index]?.tools ?? context.added_tools;
}

const tool_name = (tool: string) => tool.trim().toLowerCase();

/** Why one generated member cannot be saved, as sentences to fix. */
function member_problems(
	who: string,
	member: TeamMemberDraft,
	allowed: readonly string[],
) {
	const problems: string[] = [];

	if (
		!member.name.trim() ||
		!member.responsibilities.trim() ||
		!member.instructions.trim()
	)
		problems.push(
			`${who} needs a name, responsibilities and instructions.`,
		);

	for (const part of [
		'name',
		'responsibilities',
		'instructions',
	] as const)
		if (member[part].trim().length > team_limits[part])
			problems.push(
				`${who}'s ${part} is longer than ${team_limits[part]} characters.`,
			);

	const refused = [...new Set(member.tools.map(tool_name))].filter(
		(tool) => tool && !allowed.includes(tool),
	);

	if (refused.length)
		problems.push(
			`${who} cannot have ${refused.join(', ')}: ${
				allowed.length
					? `choose only from ${allowed.join(', ')}`
					: 'this member has no tools to choose from, so give none'
			}.`,
		);

	return problems;
}

/** Who a place's member is, as a sentence names it. */
function place_label(
	draft: TeamDraft,
	place: DraftPlace,
	index: number,
) {
	if (!drafts_teams(draft)) return `Specialist ${index + 1}`;

	const team = draft.teams?.[place.team];
	const name = team?.name.trim() || `team ${place.team + 1}`;

	if (place.role === 'team_lead') return `The lead of ${name}`;

	const of_team = team?.members.indexOf(place.member) ?? 0;

	return `Member ${of_team + 1} of ${name}`;
}

/** Why a one-team draft has the wrong number of specialists. */
function count_problems(draft: TeamDraft, context: TeamSetupContext) {
	const { min_specialists: min, max_specialists: max } = context;
	const count = draft_places(draft).length;

	if (drafts_teams(draft))
		return count < min
			? [
					`Give at least ${min} members besides the factory lead in all, as no member is removed; you gave ${count}.`,
				]
			: [];

	if (
		(context.teams?.length ?? 0) > 1 &&
		min > factory_max_team_members
	)
		return [
			`This factory has ${min} members besides its lead, more than one team holds (${factory_max_team_members}): keep them in 2 to ${factory_max_teams} teams.`,
		];

	if (count >= min && count <= max) return [];

	return [
		min === max
			? `Give exactly ${min} specialists; you gave ${count}.`
			: `Give between ${min} and ${max} specialists; you gave ${count}.`,
	];
}

/** Why a draft's teams cannot stand, as sentences; none for one team. */
function teams_problems(draft: TeamDraft) {
	const teams = draft.teams ?? [];

	if (!teams.length) return [];

	const problems: string[] = [];

	if (teams.length === 1)
		problems.push(
			'Give 2 to 4 teams, or for one team leave teams out and give specialists.',
		);

	if (draft.specialists.length)
		problems.push(
			'With teams, give each member in its team and leave specialists empty.',
		);

	for (const team of teams)
		if (!team.purpose.trim())
			problems.push(
				`Give the team "${team.name.trim()}" a purpose of one line.`,
			);

	const members: PlanMember[] = [
		{ name: draft.lead.name, role: 'lead' },
		...draft_places(draft).map((place) => ({
			name: place.member.name,
			role: place.role,
			team: teams[place.team]?.name ?? '',
		})),
	];

	problems.push(...team_plan_problems({ teams, members }));

	return problems;
}

/**
 * Why the team the generator wrote cannot be saved, as sentences it
 * can fix; empty when it can. Checked against the number of members
 * allowed (never fewer than now; with teams, the team limits) and the
 * tools each member may have: a tool the member or the tenant does
 * not have is refused, never granted.
 */
export function team_problems(
	draft: TeamDraft,
	context: TeamSetupContext,
): string[] {
	const places = draft_places(draft);

	const problems = [
		...count_problems(draft, context),
		...teams_problems(draft),
		...member_problems('The lead', draft.lead, context.lead.tools),
		...places.flatMap((place, index) =>
			member_problems(
				place_label(draft, place, index),
				place.member,
				specialist_tools(context, index),
			),
		),
	];

	const names = [
		draft.lead,
		...places.map((place) => place.member),
	].flatMap((member) => {
		const name = member.name.trim().toLowerCase();

		return name ? [name] : [];
	});

	if (new Set(names).size !== names.length)
		problems.push('Give each member a different name.');

	return [...new Set(problems)];
}

const one_line = (text: string) => text.trim().replace(/\s+/g, ' ');

/**
 * The team as it is saved: text trimmed, responsibilities and team
 * purposes on one line, and each member's tools narrowed to those it
 * may have, each once. Call it on a team `team_problems` found nothing
 * wrong with; the narrowing is repeated here so a tool is never
 * granted by a caller that skipped the check.
 */
export function resolved_team(
	draft: TeamDraft,
	context: TeamSetupContext,
): TeamDraft {
	const resolved = map_draft(draft, (member, place) => {
		const allowed = place
			? specialist_tools(context, place - 1)
			: context.lead.tools;

		return {
			name: one_line(member.name),
			responsibilities: one_line(member.responsibilities),
			instructions: member.instructions.trim(),
			tools: allowed.filter((tool) =>
				member.tools.map(tool_name).includes(tool),
			),
		};
	});

	if (!resolved.teams) return resolved;

	return {
		...resolved,
		teams: resolved.teams.map((team) => ({
			...team,
			name: one_line(team.name),
			purpose: one_line(team.purpose),
		})),
	};
}

/** The team in a few markdown lines: who each member is, team by team. */
export function team_summary(team: TeamDraft) {
	const line = (member: TeamMemberDraft, role?: string) =>
		`**${member.name}**${role ? ` (${role})` : ''}: ${member.responsibilities}`;

	if (!drafts_teams(team))
		return [
			`- ${line(team.lead, 'lead')}`,
			...team.specialists.map((member) => `- ${line(member)}`),
		].join('\n');

	return [
		`- ${line(team.lead, 'factory lead')}`,
		...(team.teams ?? []).flatMap((item) => [
			`- **${item.name}**: ${item.purpose}`,
			`  - ${line(item.lead, 'team lead')}`,
			...item.members.map((member) => `  - ${line(member)}`),
		]),
	].join('\n');
}

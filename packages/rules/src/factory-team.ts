import {
	factory_max_specialists,
	tools as registry_tools,
	type FactoryMember,
	type FactoryMemberInput,
	type TeamDraft,
	type TeamMemberDraft,
	type TeamSeat,
	type TeamSetupContext,
} from '@werkerai/domain';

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
 * tool when the preset names none).
 */
export function team_setup_context(input: {
	factory_name: string;
	brief: string;
	/** The factory's members as they are now. */
	members: readonly Pick<
		FactoryMember,
		| 'role'
		| 'name'
		| 'responsibilities'
		| 'instructions'
		| 'allowed_tools'
	>[];
	/** Member tools the tenant's setup has now. */
	offered: readonly string[];
	/** The specialist preset's tools; null when it names none. */
	preset_tools: readonly string[] | null;
}): TeamSetupContext | undefined {
	const seat = (
		member: (typeof input.members)[number],
	): TeamSeat => ({
		name: member.name,
		responsibilities: member.responsibilities,
		instructions: member.instructions,
		tools: member.allowed_tools.filter((tool) =>
			input.offered.includes(tool),
		),
	});

	const lead = input.members.find((member) => member.role === 'lead');

	if (!lead) return undefined;

	const specialists = input.members.filter(
		(member) => member.role === 'member',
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

/**
 * Why the team the generator wrote cannot be saved, as sentences it
 * can fix; empty when it can. Checked against the number of
 * specialists allowed and the tools each member may have: a tool the
 * member or the tenant does not have is refused, never granted.
 */
export function team_problems(
	draft: TeamDraft,
	context: TeamSetupContext,
): string[] {
	const { min_specialists: min, max_specialists: max } = context;
	const count = draft.specialists.length;
	const problems: string[] = [];

	if (count < min || count > max)
		problems.push(
			min === max
				? `Give exactly ${min} specialists; you gave ${count}.`
				: `Give between ${min} and ${max} specialists; you gave ${count}.`,
		);

	problems.push(
		...member_problems('The lead', draft.lead, context.lead.tools),
		...draft.specialists.flatMap((member, index) =>
			member_problems(
				`Specialist ${index + 1}`,
				member,
				specialist_tools(context, index),
			),
		),
	);

	const names = [draft.lead, ...draft.specialists].flatMap(
		(member) => {
			const name = member.name.trim().toLowerCase();

			return name ? [name] : [];
		},
	);

	if (new Set(names).size !== names.length)
		problems.push('Give each member a different name.');

	return problems;
}

const one_line = (text: string) => text.trim().replace(/\s+/g, ' ');

/**
 * The team as it is saved: text trimmed, responsibilities on one
 * line, and each member's tools narrowed to those it may have, each
 * once. Call it on a team `team_problems` found nothing wrong with;
 * the narrowing is repeated here so a tool is never granted by a
 * caller that skipped the check.
 */
export function resolved_team(
	draft: TeamDraft,
	context: TeamSetupContext,
): TeamDraft {
	const resolved = (
		member: TeamMemberDraft,
		allowed: readonly string[],
	): TeamMemberDraft => ({
		name: one_line(member.name),
		responsibilities: one_line(member.responsibilities),
		instructions: member.instructions.trim(),
		tools: allowed.filter((tool) =>
			member.tools.map(tool_name).includes(tool),
		),
	});

	return {
		lead: resolved(draft.lead, context.lead.tools),
		specialists: draft.specialists.map((member, index) =>
			resolved(member, specialist_tools(context, index)),
		),
	};
}

/** The team in a few markdown lines: who each member is. */
export function team_summary(team: TeamDraft) {
	return [
		`- **${team.lead.name}** (lead): ${team.lead.responsibilities}`,
		...team.specialists.map(
			(member) => `- **${member.name}**: ${member.responsibilities}`,
		),
	].join('\n');
}

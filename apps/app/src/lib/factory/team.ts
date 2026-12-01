import type { FactoryStarterMember } from '@werkerai/domain';

/**
 * Changes to who is in a starter's team, made on its page and saved
 * whole (`edit_starter_team`). The lead is always first, as a starter
 * keeps it. The server checks the result against the starter rules.
 */

type Members = readonly FactoryStarterMember[];

/** The lead first, then the specialists in their order. */
const lead_first = (members: Members) => [
	...members.filter((member) => member.role === 'lead'),
	...members.filter((member) => member.role !== 'lead'),
];

/** A name no member has yet: the base, or the base with a number. */
export function free_name(
	members: readonly { name: string }[],
	base: string,
) {
	const taken = new Set(
		members.map((member) => member.name.trim().toLowerCase()),
	);

	if (!taken.has(base.toLowerCase())) return base;

	for (let count = 2; ; count++) {
		const name = `${base} ${count}`;

		if (!taken.has(name.toLowerCase())) return name;
	}
}

/** A new specialist at the end, as the specialist preset has it. */
export function add_member(
	members: Members,
	preset: Omit<FactoryStarterMember, 'role'>,
): FactoryStarterMember[] {
	return [
		...members,
		{
			...preset,
			role: 'member',
			name: free_name(members, preset.name),
			allowed_tools: [...preset.allowed_tools],
		},
	];
}

/** Without the member at `index`; the lead cannot be removed. */
export function remove_member(
	members: Members,
	index: number,
): FactoryStarterMember[] {
	return members[index]?.role === 'lead'
		? [...members]
		: members.filter((_member, at) => at !== index);
}

/** The member at `index` becomes the lead; the lead before it a specialist. */
export function make_lead(
	members: Members,
	index: number,
): FactoryStarterMember[] {
	if (!members[index]) return [...members];

	return lead_first(
		members.map((member, at) => ({
			...member,
			role: at === index ? 'lead' : 'member',
		})),
	);
}

/** A specialist one place up (-1) or down (1) among the specialists. */
export function move_member(
	members: Members,
	index: number,
	by: -1 | 1,
): FactoryStarterMember[] {
	const to = index + by;
	const member = members[index];
	const other = members[to];

	if (
		!member ||
		!other ||
		member.role === 'lead' ||
		other.role === 'lead'
	)
		return [...members];

	const moved = [...members];

	moved[index] = other;
	moved[to] = member;

	return moved;
}

/** The member tools a workspace has, from its `name@version` capabilities. */
export function member_tools(capabilities: readonly string[]) {
	return ['shell', 'classify'].filter((tool) =>
		capabilities.some((capability) =>
			capability.startsWith(`${tool}@`),
		),
	);
}

export type MemberTool = 'shell' | 'classify';

/** The names among `tools` that are member tools, as a form sends them. */
export function as_member_tools(
	tools: readonly string[],
): MemberTool[] {
	return tools.filter(
		(tool): tool is MemberTool =>
			tool === 'shell' || tool === 'classify',
	);
}

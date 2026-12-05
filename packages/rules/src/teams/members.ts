import { tools as registry_tools } from '@werkerai/domain';

/** The longest each part of a proposed member may be, in characters. */
export const team_limits = {
	name: 80,
	responsibilities: 600,
	instructions: 6000,
} as const;

/**
 * The longest a factory's or a saved team's name and description may
 * be. One limit for both, as a factory is saved as a team with its
 * description; the longest written at creation so far is about 3300.
 */
export const factory_text_limits = {
	name: 200,
	description: 4000,
} as const;

/** Which of a member's texts are longer than `team_limits`, as sentences. */
export function member_text_problems(
	member: {
		readonly name: string;
		readonly responsibilities: string;
		readonly instructions: string;
	},
	who: string,
) {
	return (
		['name', 'responsibilities', 'instructions'] as const
	).flatMap((part) =>
		member[part].trim().length > team_limits[part]
			? [
					`${who}'s ${part} is longer than ${team_limits[part]} characters.`,
				]
			: [],
	);
}

/** Tool names that can be saved in a member's allowed list. */
export const member_tool_names: readonly string[] = Object.entries(
	registry_tools,
)
	.filter(([, tool]) => 'member_selectable' in tool)
	.map(([name]) => name);

/**
 * The tools a factory member can be allowed that the workspace's setup
 * really has: the shell with a sandbox, and each other one that a run
 * is given.
 */
export function member_tools_offered(
	given: readonly string[],
	sandbox = given.includes('shell'),
) {
	return member_tool_names.filter((name) =>
		name === 'shell' ? sandbox : given.includes(name),
	);
}

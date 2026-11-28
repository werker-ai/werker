import { tools as registry_tools } from '@werkerai/domain';

/** The longest each part of a proposed member may be, in characters. */
export const team_limits = {
	name: 80,
	responsibilities: 600,
	instructions: 6000,
} as const;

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

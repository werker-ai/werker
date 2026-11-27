import { mention_handle } from '#lib/mentions.js';
import { team_board_copy as copy } from '#lib/messaging.js';
import {
	factory_max_team_members,
	factory_max_teams,
} from '@werkerai/domain';
import { has_teams, team_view } from './ops.ts';
import type { Board } from './types.ts';

/**
 * Why a board cannot be saved, as sentences the board shows before it
 * saves; empty when it can. The same limits as `team_plan_problems` in
 * packages/rules/src/teams/limits.ts, which the web app may not import
 * (tools/checks/policy.ts): keep the two in step. The server checks
 * again and says more.
 */

/** The longest a team's name and purpose may be, in characters. */
export const team_text_limits = { name: 40, purpose: 200 } as const;

/** What `@` already means in a room; no team may take it. */
const reserved_handles = new Set([
	'lead',
	'all',
	'everyone',
	'factory',
]);

function name_problems(board: Board) {
	const problems: string[] = [];
	const seen = new Set<string>();

	for (const team of board.teams) {
		const name = team.name.trim();
		const handle = mention_handle(name);

		if (!name) problems.push(copy.problem_name_empty);
		else if (name.length > team_text_limits.name)
			problems.push(copy.problem_name_long(team_text_limits.name));
		else if (seen.has(handle))
			problems.push(copy.problem_name_taken(name));
		else if (reserved_handles.has(handle))
			problems.push(copy.problem_name_reserved(name));

		if (team.purpose.trim().length > team_text_limits.purpose)
			problems.push(
				copy.problem_purpose_long(team_text_limits.purpose),
			);

		seen.add(handle);
	}

	return problems;
}

function team_problems(board: Board) {
	const several = has_teams(board);

	return board.teams.flatMap((team) => {
		const view = team_view(board, team.key);
		const problems: string[] = [];

		const leads = board.members.filter(
			(member) =>
				member.role === 'team_lead' && member.team === team.key,
		);

		if (several && leads.length !== 1)
			problems.push(copy.problem_lead(team.name));

		if (view.members.length > factory_max_team_members)
			problems.push(
				copy.problem_full(team.name, factory_max_team_members),
			);

		if (!several && view.members.length === 0)
			problems.push(copy.cannot_remove_last);

		return problems;
	});
}

export function board_problems(board: Board): string[] {
	const problems: string[] = [];

	if (board.teams.length > factory_max_teams)
		problems.push(copy.problem_teams(factory_max_teams));

	return [
		...new Set([
			...problems,
			...name_problems(board),
			...team_problems(board),
		]),
	];
}

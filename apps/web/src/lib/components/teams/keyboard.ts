import { team_full, team_view } from '#lib/factory/board/ops.js';
import type { Board } from '#lib/factory/board/types.js';

/**
 * Moving a member on the team board without a mouse: Space on its
 * handle picks it up, the arrows move it across teams (left, right)
 * and places (up, down), Space drops it, Escape puts it back. Dragging
 * with a pointer goes through the same pick, over and drop.
 */

/** Where a picked-up member would go: a team and a place in it. */
export type Pick = {
	readonly key: string;
	/** The team it was picked up from. */
	readonly from: string;
	readonly team: string;
	/** Its place among the team's members, from 0. */
	readonly at: number;
};

/** The team's members a picked-up member would sit among. */
const others = (board: Board, team: string, key: string) =>
	team_view(board, team).members.filter(
		(member) => member.key !== key,
	);

/** The member picked up where it is; undefined for a lead. */
export function pick(board: Board, key: string): Pick | undefined {
	const member = board.members.find((each) => each.key === key);

	if (member?.role !== 'member' || member.team === null)
		return undefined;

	return {
		key,
		from: member.team,
		team: member.team,
		at: team_view(board, member.team).members.indexOf(member),
	};
}

/** The pick over `team` at `at`, the place kept within the team. */
export const over = (
	board: Board,
	picked: Pick,
	team: string,
	at: number,
): Pick => ({
	...picked,
	team,
	at: Math.max(
		0,
		Math.min(at, others(board, team, picked.key).length),
	),
});

export type BoardKey =
	| 'ArrowLeft'
	| 'ArrowRight'
	| 'ArrowUp'
	| 'ArrowDown';

export const is_board_key = (key: string): key is BoardKey =>
	['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(key);

/** The pick after an arrow: across teams or up and down the places. */
export function step(
	board: Board,
	picked: Pick,
	key: BoardKey,
): Pick {
	if (key === 'ArrowUp')
		return over(board, picked, picked.team, picked.at - 1);

	if (key === 'ArrowDown')
		return over(board, picked, picked.team, picked.at + 1);

	const index = board.teams.findIndex(
		(team) => team.key === picked.team,
	);

	const by = key === 'ArrowLeft' ? -1 : 1;
	const team = board.teams[index + by];

	return team ? over(board, picked, team.key, picked.at) : picked;
}

/** The member cannot go there: another team, already full. */
export const blocked = (board: Board, picked: Pick) =>
	picked.team !== picked.from && team_full(board, picked.team);

/** The member would stay where it was. */
export const unmoved = (board: Board, picked: Pick) =>
	picked.team === picked.from &&
	picked.at === pick(board, picked.key)?.at;

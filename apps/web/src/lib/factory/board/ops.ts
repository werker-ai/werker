import { free_name } from '#lib/factory/team.js';
import {
	factory_max_team_members,
	factory_max_teams,
} from '@werkerai/domain';
import type {
	Board,
	BoardKind,
	BoardMember,
	BoardTeam,
	MemberFields,
} from './types.ts';

/**
 * Changes to a board's teams, made on the team board and saved whole.
 * Each returns a new board in order (the factory lead, then each team
 * with its lead first) and leaves the board as it was when the change
 * cannot be made; the board checks the result (`problems.ts`) and the
 * server checks it again. With one team the factory lead leads it and
 * it has no team lead; with more, each team has one.
 */

export const has_teams = (board: Board) => board.teams.length > 1;

export const factory_lead_of = (board: Board) =>
	board.members.find((member) => member.role === 'lead');

/** A team's lead (the factory lead with one team) and its members. */
export function team_view(board: Board, team: string) {
	const lead = has_teams(board)
		? board.members.find(
				(member) =>
					member.role === 'team_lead' && member.team === team,
			)
		: factory_lead_of(board);

	return {
		lead,
		members: board.members.filter(
			(member) => member.role === 'member' && member.team === team,
		),
	};
}

/** No more members fit in the team besides its lead. */
export const team_full = (board: Board, team: string) =>
	team_view(board, team).members.length >= factory_max_team_members;

export const teams_full = (board: Board) =>
	board.teams.length >= factory_max_teams;

/** The factory lead, then each team: its lead, then its members. */
export function ordered(board: Board): Board {
	const rank = (member: BoardMember) => {
		if (member.role === 'lead') return -1;

		const team = board.teams.findIndex(
			(each) => each.key === member.team,
		);

		return (
			(team < 0 ? board.teams.length : team) * 2 +
			Number(member.role === 'member')
		);
	};

	return {
		teams: [...board.teams],
		members: board.members
			.map((member, at) => ({ member, at }))
			.sort((a, b) => rank(a.member) - rank(b.member) || a.at - b.at)
			.map(({ member }) => member),
	};
}

/** A team name no team has yet: the base, or the base with a number. */
export const free_team_name = (board: Board, base: string) =>
	free_name(board.teams, base);

function new_key(board: Board, prefix: string) {
	const keys = new Set([
		...board.teams.map((team) => team.key),
		...board.members.map((member) => member.key),
	]);

	for (
		let count = board.teams.length + board.members.length;
		;
		count++
	)
		if (!keys.has(`${prefix}${count}`)) return `${prefix}${count}`;
}

/** A new member of `team` from a preset, with a name no one has. */
function from_preset(
	board: Board,
	preset: MemberFields,
	role: BoardMember['role'],
	team: string,
	name: string,
): BoardMember {
	return {
		...preset,
		allowed_tools: [...preset.allowed_tools],
		key: new_key(board, 'new-member-'),
		agent_id: null,
		role,
		team,
		name: free_name(board.members, name),
	};
}

/**
 * A new team at the end, with a lead from the lead preset named after
 * it. From one team to two, the first team gets its own lead too.
 */
export function add_team(
	board: Board,
	team: { name: string; purpose: string },
	lead: MemberFields,
): Board {
	if (teams_full(board)) return ordered(board);

	const first = board.teams[0];
	let next: Board = { ...board, members: [...board.members] };

	if (first && board.teams.length === 1)
		next.members.push(
			from_preset(
				next,
				lead,
				'team_lead',
				first.key,
				`${first.name} Lead`,
			),
		);

	const added: BoardTeam = {
		key: new_key(next, 'new-team-'),
		id: null,
		name: team.name.trim(),
		purpose: team.purpose.trim(),
	};

	next = { ...next, teams: [...next.teams, added] };
	next.members.push(
		from_preset(
			next,
			lead,
			'team_lead',
			added.key,
			`${added.name} Lead`,
		),
	);

	return ordered(next);
}

/** The team with a new name and purpose. */
export const edit_team = (
	board: Board,
	key: string,
	team: { name: string; purpose: string },
): Board =>
	ordered({
		...board,
		teams: board.teams.map((each) =>
			each.key === key
				? {
						...each,
						name: team.name.trim(),
						purpose: team.purpose.trim(),
					}
				: each,
		),
	});

/**
 * Whether a team can go: never the last; on a factory, only when no
 * member besides its lead is in it, as a factory keeps every member.
 */
export const can_remove_team = (
	board: Board,
	key: string,
	kind: BoardKind,
) =>
	has_teams(board) &&
	(kind === 'starter' || team_view(board, key).members.length === 0);

/** Where a removed team's lead goes on a factory: the first team left. */
export const lead_joins = (board: Board, key: string) =>
	board.teams.find((team) => team.key !== key);

/**
 * Without the team. A starter drops its members with it; on a factory
 * its lead joins the first team left as a member. With one team left,
 * its lead becomes a member, as the factory lead leads it.
 */
export function remove_team(
	board: Board,
	key: string,
	kind: BoardKind,
): Board {
	if (!can_remove_team(board, key, kind)) return ordered(board);

	const joins = lead_joins(board, key)?.key ?? null;
	const teams = board.teams.filter((team) => team.key !== key);

	const members = board.members.flatMap((member) => {
		if (member.team !== key) return [member];

		return kind === 'starter'
			? []
			: [{ ...member, role: 'member' as const, team: joins }];
	});

	return ordered({
		teams,
		members:
			teams.length > 1
				? members
				: members.map((member) =>
						member.role === 'team_lead'
							? { ...member, role: 'member' as const }
							: member,
					),
	});
}

/**
 * The member moved into `team`, before the member at `at` among that
 * team's members (the end when past them). Only a member moves: a lead
 * stays with its team.
 */
export function move_member(
	board: Board,
	key: string,
	team: string,
	at: number,
): Board {
	const member = board.members.find((each) => each.key === key);

	if (
		member?.role !== 'member' ||
		!board.teams.some((each) => each.key === team)
	)
		return ordered(board);

	const rest = board.members.filter((each) => each.key !== key);

	const before = rest.filter(
		(each) => each.role === 'member' && each.team === team,
	)[at];

	const index = before ? rest.indexOf(before) : rest.length;
	const members = [...rest];

	members.splice(index, 0, { ...member, team });

	return ordered({ ...board, members });
}

/**
 * The member leads its team; the lead before it becomes a member of
 * the same team. With one team it becomes the factory lead.
 */
export function make_team_lead(board: Board, key: string): Board {
	const member = board.members.find((each) => each.key === key);

	if (member?.role !== 'member' || member.team === null)
		return ordered(board);

	const team = member.team;
	const several = has_teams(board);
	const led = several ? 'team_lead' : 'lead';

	return ordered({
		...board,
		members: board.members.map((each) => {
			if (each.key === key) return { ...each, role: led };

			if (each.role !== led || (several && each.team !== team))
				return each;

			return { ...each, role: 'member' as const, team };
		}),
	});
}

/** A new member at the end of `team`, unless the team is full. */
export function add_member(
	board: Board,
	team: string,
	preset: MemberFields,
): Board {
	if (team_full(board, team)) return ordered(board);

	return ordered({
		...board,
		members: [
			...board.members,
			from_preset(board, preset, 'member', team, preset.name),
		],
	});
}

/** Without the member; a lead or a team lead cannot be removed. */
export const remove_member = (board: Board, key: string): Board =>
	ordered({
		...board,
		members: board.members.filter(
			(member) => member.key !== key || member.role !== 'member',
		),
	});

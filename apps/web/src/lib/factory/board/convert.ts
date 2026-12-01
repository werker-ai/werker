import { member_marks, type MemberMark } from '#lib/factory/marks.js';
import type {
	Factory,
	FactoryRole,
	FactoryStarterMember,
	FactoryStarterTeam,
} from '@werkerai/domain';
import { ordered } from './ops.ts';
import type { Board, BoardPresets, MemberFields } from './types.ts';

/**
 * A starter's or a factory's teams as a board, and a board as what
 * `edit_starter_team` and `edit_factory_teams` save.
 */

const fields = (member: MemberFields): MemberFields => ({
	name: member.name,
	instructions: member.instructions,
	responsibilities: member.responsibilities,
	model_id: member.model_id,
	allowed_tools: [...member.allowed_tools],
});

/** A starter's teams and members; a member names its team. */
export function starter_board(
	teams: readonly FactoryStarterTeam[],
	members: readonly FactoryStarterMember[],
): Board {
	const keyed = teams.map((team, at) => ({
		key: `team-${at}`,
		id: null,
		name: team.name,
		purpose: team.purpose,
	}));

	const team_key = (name: string | undefined) => {
		const key = name?.trim().toLowerCase();

		return (
			keyed.find((team) => team.name.trim().toLowerCase() === key)
				?.key ??
			keyed[0]?.key ??
			null
		);
	};

	return ordered({
		teams: keyed,
		members: members.map((member) => ({
			...fields(member),
			key: `member:${member.name}`,
			agent_id: null,
			role: member.role,
			team: member.role === 'lead' ? null : team_key(member.team),
		})),
	});
}

/** What `edit_starter_team` saves: teams by name, members naming theirs. */
export function starter_plan(board: Board) {
	const name_of = (key: string | null) =>
		board.teams.find((team) => team.key === key)?.name;

	return {
		teams: board.teams.map((team) => ({
			name: team.name,
			purpose: team.purpose,
		})),
		members: board.members.map((member): FactoryStarterMember => {
			const team =
				member.role === 'lead' ? undefined : name_of(member.team);

			const saved: FactoryStarterMember = {
				...fields(member),
				role: member.role,
			};

			if (team !== undefined) saved.team = team;

			return saved;
		}),
	};
}

/** A factory's teams and members, keyed by their IDs. */
export const factory_board = (factory: Factory): Board =>
	ordered({
		teams: factory.teams.map((team) => ({
			key: team.id,
			id: team.id,
			name: team.name,
			purpose: team.purpose,
		})),
		members: factory.members.map((member) => ({
			...fields(member),
			key: member.agent_id,
			agent_id: member.agent_id,
			role: member.role,
			team: member.team_id,
		})),
	});

type ExistingMember = {
	agent_id: string;
	role: FactoryRole;
	team: number | null;
};

type NewMember = MemberFields & {
	agent_id: null;
	role: FactoryRole;
	team: number;
};

/**
 * What `edit_factory_teams` saves: teams with their IDs (null for a new
 * one), and every member with the index of its team. A new member
 * (no agent yet) is sent whole.
 */
export function factory_plan(board: Board) {
	const index_of = (key: string | null) =>
		board.teams.findIndex((team) => team.key === key);

	return {
		teams: board.teams.map((team) => ({
			id: team.id,
			name: team.name,
			purpose: team.purpose,
		})),
		members: board.members.map(
			(member): ExistingMember | NewMember => {
				const at = index_of(member.team);
				const team = member.role === 'lead' || at < 0 ? null : at;

				if (member.agent_id !== null)
					return {
						agent_id: member.agent_id,
						role: member.role,
						team,
					};

				return {
					...fields(member),
					agent_id: null,
					role: member.role,
					team: Math.max(at, 0),
				};
			},
		),
	};
}

/**
 * What a lead and a member added on the board start as: the workspace's
 * default team's lead and first specialist, on a model the workspace
 * offers (else `model`) and with the tools it has.
 */
export function board_presets(
	team: { members: readonly FactoryStarterMember[] } | undefined,
	model: string,
	models: readonly string[],
	tools: readonly string[],
): BoardPresets {
	const start = (member: FactoryStarterMember | undefined) => ({
		name: member?.name ?? '',
		instructions: member?.instructions ?? '',
		responsibilities: member?.responsibilities ?? '',
		model_id:
			member && models.includes(member.model_id)
				? member.model_id
				: model,
		allowed_tools: (member?.allowed_tools ?? []).filter((tool) =>
			tools.includes(tool),
		),
	});

	const members = team?.members ?? [];

	return {
		lead: start(members.find((member) => member.role === 'lead')),
		member: start(members.find((member) => member.role !== 'lead')),
	};
}

/** Each member's mark by its key: by team with two or more teams. */
export const board_marks = (board: Board): Map<string, MemberMark> =>
	member_marks(
		board.members.map((member) => ({
			agent_id: member.key,
			name: member.name,
			role: member.role,
			team_id: member.team,
		})),
		board.teams.map((team) => ({ id: team.key })),
	);

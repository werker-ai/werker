import {
	factory_default_team_name,
	type FactoryStarterTeam,
	type VersionChange,
} from '@werkerai/domain';
import {
	text_change,
	value_change,
	whole,
} from '../versions/fields.ts';

type Team = Readonly<FactoryStarterTeam>;

type Member = {
	readonly name: string;
	readonly role: string;
	readonly team?: string | undefined;
};

/** A starter or factory snapshot as its teams are compared. */
export type TeamSide = {
	readonly teams?: readonly Team[] | undefined;
	readonly members: readonly Member[];
};

const key = (text: string) => text.trim().toLowerCase();

/** A side's teams: its own, or one team when it was saved before teams. */
const teams_of = (side: TeamSide): readonly Team[] =>
	side.teams?.length
		? side.teams
		: [{ name: factory_default_team_name, purpose: '' }];

/** The index of a member's team in its side's teams; -1 for the factory lead. */
function team_index(side: TeamSide, member: Member) {
	if (member.role === 'lead') return -1;

	const teams = teams_of(side);

	const at = teams.findIndex(
		(team) => key(team.name) === key(member.team ?? ''),
	);

	return Math.max(0, at);
}

/** The name of a team's lead: its team lead, or the factory lead with one team. */
function lead_name(side: TeamSide, index: number) {
	const lead =
		teams_of(side).length > 1
			? side.members.find(
					(member) =>
						member.role === 'team_lead' &&
						team_index(side, member) === index,
				)
			: side.members.find((member) => member.role === 'lead');

	return lead ? key(lead.name) : '';
}

/**
 * Which team of `before` each team of `after` was: the one with the
 * same name, else the one with the same lead, else an unclaimed one at
 * the same place (a renamed team), else none (a new team). Indexes
 * into `before`'s teams, or -1.
 */
export function match_teams(before: TeamSide, after: TeamSide) {
	const was = teams_of(before);
	const now = teams_of(after);
	const taken = new Set<number>();

	const claim = (at: number) => {
		if (at < 0 || taken.has(at)) return -1;
		taken.add(at);

		return at;
	};

	const matches = now.map((team) =>
		claim(
			was.findIndex(
				(candidate) => key(candidate.name) === key(team.name),
			),
		),
	);

	for (const [index, at] of matches.entries()) {
		const lead = lead_name(after, index);

		if (at >= 0 || !lead) continue;
		matches[index] = claim(
			was.findIndex(
				(_, candidate) =>
					!taken.has(candidate) &&
					lead_name(before, candidate) === lead,
			),
		);
	}

	return matches.map((at, index) =>
		at >= 0 || index >= was.length ? at : claim(index),
	);
}

/**
 * What differs between two sides' teams: each team renamed, with a new
 * purpose, added or removed (part `team`, by its name after; removed by
 * its name before); and `moved`, the change of one member between them
 * (field `team`, by team names), none when it stayed in the same team
 * however it was renamed, or either side is the factory lead.
 */
export function team_diff(before: TeamSide, after: TeamSide) {
	const was = teams_of(before);
	const now = teams_of(after);
	const matches = match_teams(before, after);

	const part = (team: Team) =>
		({ kind: 'team', label: team.name }) as const;

	const changes: VersionChange[] = [
		...now.flatMap((team, index) => {
			const old = was[matches[index] ?? -1];

			return old
				? [
						...value_change(part(team), 'name', old.name, team.name),
						...text_change(
							part(team),
							'purpose',
							old.purpose,
							team.purpose,
						),
					]
				: [whole(part(team), 'added', team.purpose)];
		}),
		...was.flatMap((team, index) =>
			matches.includes(index)
				? []
				: [whole(part(team), 'removed', team.purpose)],
		),
	];

	const moved = (
		member_before: Member,
		member_after: Member,
	): VersionChange[] => {
		const from = team_index(before, member_before);
		const to = team_index(after, member_after);

		if (from < 0 || to < 0 || matches[to] === from) return [];

		return value_change(
			{ kind: 'member', label: member_after.name },
			'team',
			was[from]?.name ?? null,
			now[to]?.name ?? null,
		);
	};

	return { changes, moved };
}

/**
 * How a starter is shown: its members' marks, a diff split by member,
 * and its outcome figures. The data is from `StarterOverview` and
 * `VersionChange[]` (packages/domain/src/starter-changes.ts).
 */

import {
	member_marks,
	team_tone,
	type MemberMark,
} from '#lib/factory/marks.js';
import { money } from '#lib/observability-format.js';
import type {
	StarterOutcomes,
	VersionChange,
} from '@werkerai/domain';

/**
 * Each member's mark and colour, in the starter's order (lead first),
 * as a factory made from it would show them: by team with two or more
 * teams. A starter's members have no IDs, so each is keyed by its
 * place, and a team by its name.
 */
export function starter_marks(
	members: readonly { name: string; role?: string; team?: string }[],
	teams: readonly { name: string }[] = [],
): MemberMark[] {
	const marks = member_marks(
		members.map((member, index) => ({
			agent_id: String(index),
			name: member.name,
			role: member.role,
			team_id: team_id(teams, member.team),
		})),
		teams.map((team) => ({ id: team.name.trim().toLowerCase() })),
	);

	return members.flatMap(
		(_member, index) => marks.get(String(index)) ?? [],
	);
}

/** A team's key in `starter_marks`: its name; absent, the first team. */
const team_id = (teams: readonly { name: string }[], team?: string) =>
	(team ?? teams[0]?.name ?? '').trim().toLowerCase();

/** The changes to one member, or to the room settings (`member` null). */
export type ChangeGroup = {
	readonly key: string;
	readonly member: string | null;
	readonly changes: readonly VersionChange[];
};

/**
 * A diff split into the room settings and each member, in the order
 * they first appear, so each member's changes read together.
 */
export function change_groups(
	changes: readonly VersionChange[],
): ChangeGroup[] {
	const groups = new Map<
		string,
		{ member: string | null; changes: VersionChange[] }
	>();

	for (const change of changes) {
		const member =
			change.part?.kind === 'member' ? change.part.label : null;

		const key = member === null ? 'room' : `member:${member}`;
		const group = groups.get(key);

		if (group) group.changes.push(change);
		else groups.set(key, { member, changes: [change] });
	}

	return [...groups].map(([key, group]) => ({ key, ...group }));
}

/** One line of a diff about teams, as the team board's diff shows it. */
export type TeamLine =
	| { kind: 'renamed'; before: string; after: string }
	| { kind: 'purpose'; team: string; purpose: string }
	| { kind: 'added' | 'removed'; team: string; purpose: string }
	| { kind: 'moved'; member: string; before: string; after: string };

const text = (value: VersionChange['after']) =>
	value === null ? '' : String(value);

/** A change as a team line, or null when it is not about teams. */
function team_line(change: VersionChange): TeamLine | null {
	if (change.part?.kind === 'member' && change.field === 'team')
		return {
			kind: 'moved',
			member: change.part.label,
			before: text(change.before),
			after: text(change.after),
		};

	if (change.part?.kind !== 'team') return null;

	const team = change.part.label;

	if (change.field === 'name')
		return {
			kind: 'renamed',
			before: text(change.before),
			after: text(change.after) || team,
		};

	if (change.field === 'purpose')
		return { kind: 'purpose', team, purpose: text(change.after) };

	if (change.kind === 'added')
		return { kind: 'added', team, purpose: text(change.after) };

	return { kind: 'removed', team, purpose: text(change.before) };
}

/**
 * A diff's changes to teams (renamed, new, removed, a new purpose) and
 * members moving between them, as lines; the rest as they were.
 */
export function team_lines(changes: readonly VersionChange[]) {
	const lines: TeamLine[] = [];
	const rest: VersionChange[] = [];

	for (const change of changes) {
		const line = team_line(change);

		if (line) lines.push(line);
		else rest.push(change);
	}

	return { lines, rest };
}

/** A team's colour by its name in `teams`, as the board shows it. */
export function team_tone_of(
	teams: readonly { name: string }[],
	name: string,
) {
	const key = name.trim().toLowerCase();

	const at = teams.findIndex(
		(team) => team.name.trim().toLowerCase() === key,
	);

	return at < 0 ? undefined : team_tone(at);
}

/** A starter's outcome figures as they are shown; null where none. */
export function outcome_figures(outcomes: StarterOutcomes) {
	return {
		percent:
			outcomes.succeeded === null
				? null
				: Math.round(outcomes.succeeded * 100),
		cost:
			outcomes.cost_typical === null
				? null
				: money(outcomes.cost_typical),
	};
}

/** The mark of the member a diff group is about, matched by name. */
export const mark_for = (
	marks: readonly MemberMark[],
	name: string | null,
) => marks.find((mark) => mark.name === name);

/** What a member's editor saves: a team member or a role preset. */
export type MemberInput = {
	name: string;
	instructions: string;
	responsibilities: string;
	model_id: string;
	allowed_tools: string[];
};

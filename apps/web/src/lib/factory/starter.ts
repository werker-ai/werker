/**
 * How a starter is shown: its members' marks, a diff split by member,
 * and its outcome figures. The data is from `StarterOverview` and
 * `VersionChange[]` (packages/domain/src/starter-changes.ts).
 */

import { member_marks, type MemberMark } from '#lib/factory/marks.js';
import { format_cost } from '#lib/numbers.js';
import type {
	StarterOutcomes,
	VersionChange,
} from '@werkerai/domain';

/**
 * Each member's mark and colour, in the starter's order (lead first),
 * as a factory made from it would show them. A starter's members have
 * no IDs, so each is keyed by its place.
 */
export function starter_marks(
	members: readonly { name: string }[],
): MemberMark[] {
	const marks = member_marks(
		members.map((member, index) => ({
			agent_id: String(index),
			name: member.name,
		})),
	);

	return members.flatMap(
		(_member, index) => marks.get(String(index)) ?? [],
	);
}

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
				: format_cost(outcomes.cost_typical),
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

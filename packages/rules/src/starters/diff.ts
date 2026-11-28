import type {
	Factory,
	FactoryStarterContent,
	FactoryStarterMember,
	StarterSnapshot,
	VersionChange,
} from '@werkerai/domain';
import { starter_content } from '../factory-starters.ts';
import { field_changes, whole } from '../version-fields.ts';
import { team_diff } from './team-diff.ts';

type Member = Readonly<FactoryStarterMember>;

/** A starter's content as compared: saved before teams, it has none (one team). */
type Content = Omit<FactoryStarterContent, 'teams'> & {
	readonly teams?: FactoryStarterContent['teams'] | undefined;
};

const key = (member: Member) => member.name.trim().toLowerCase();

/** The members of one role, each with its index in the whole list. */
const of_role = (members: readonly Member[], role: Member['role']) =>
	members.flatMap((member, index) =>
		member.role === role ? [index] : [],
	);

/**
 * Which member of `before` each member of `after` was: the one with
 * the same name, else an unclaimed one at the same place among the
 * members of the same role (a renamed member), else none (a new
 * member). Indexes into `before`, or -1.
 */
export function match_members(
	before: readonly Member[],
	after: readonly Member[],
) {
	const taken = new Set<number>();

	const by_name = after.map((member) => {
		const at = before.findIndex(
			(candidate, index) =>
				!taken.has(index) && key(candidate) === key(member),
		);

		if (at >= 0) taken.add(at);

		return at;
	});

	return by_name.map((at, index) => {
		if (at >= 0) return at;
		const role = after[index]!.role;
		const place = of_role(after, role).indexOf(index);
		const was = of_role(before, role)[place];

		if (was === undefined || taken.has(was)) return -1;
		taken.add(was);

		return was;
	});
}

/**
 * A member's fields as compared: its tools in a stable order, and no
 * image (which only a factory's team has) the same as the default.
 */
const compared = (member: Member) => ({
	...member,
	allowed_tools: member.allowed_tools.toSorted(),
	sandbox_image: member.sandbox_image ?? null,
});

const member_fields = {
	values: [
		'name',
		'role',
		'model_id',
		'allowed_tools',
		'sandbox_image',
	],
	texts: ['responsibilities', 'instructions'],
} as const;

/**
 * What differs between two versions of a starter's team: the room
 * settings first (`part: null`), then its teams (`team_diff`: matched
 * by name, then lead, then place), then each member, matched by name
 * and then by place within its role (`part` is the member, by its name
 * after). A member only one side has is field `member`, added or
 * removed; one in another team is field `team`. Empty when they are
 * the same.
 */
export function diff_starter_content(
	before: Content,
	after: Content,
): VersionChange[] {
	const part = (member: Member) =>
		({ kind: 'member', label: member.name }) as const;

	const matches = match_members(before.members, after.members);
	const teams = team_diff(before, after);

	return [
		...field_changes(null, before, after, {
			values: ['turn_limit', 'listen'],
			texts: ['conversation_prompt'],
		}),
		...teams.changes,
		...after.members.flatMap((member, index) => {
			const was = before.members[matches[index] ?? -1];

			return was
				? [
						...field_changes(
							part(member),
							compared(was),
							compared(member),
							member_fields,
						),
						...teams.moved(was, member),
					]
				: [whole(part(member), 'added', member.responsibilities)];
		}),
		...before.members.flatMap((member, index) =>
			matches.includes(index)
				? []
				: [whole(part(member), 'removed', member.responsibilities)],
		),
	];
}

/**
 * How a factory's team now differs from the starter it was made from
 * or linked to: from the starter to the factory. Empty when the
 * factory still has the starter's team.
 */
export function starter_drift(
	starter: FactoryStarterContent,
	factory: Factory,
): VersionChange[] {
	return diff_starter_content(starter, starter_content(factory));
}

/** Two versions of a starter: its name and description, then its team. */
export function starter_snapshot_changes(
	before: StarterSnapshot,
	after: StarterSnapshot,
): VersionChange[] {
	return [
		...field_changes(null, before, after, {
			values: ['name'],
			texts: ['description'],
		}),
		...diff_starter_content(before, after),
	];
}

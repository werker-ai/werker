import type { FactoryRole } from '@werkerai/domain';
import {
	factory_lead_of,
	has_teams,
	room_mentions,
	team_members,
	type ShapeMember,
	type ShapeTeam,
	type TeamShape,
} from '@werkerai/rules';

/**
 * How the web app groups and scopes a factory's teams for the recipient
 * control, the status strip and the composers. Who leads whom is
 * `@werkerai/rules` (teams/shape.ts); this is only the view of it.
 *
 * With one team the factory lead leads it and nothing here changes how
 * a factory looks: one group, `@lead` the lead, `@all` everyone.
 */

/** A heading and its members, for the recipient control and the strip. */
export type TeamGroup = {
	/** The team's ID; null for the factory lead's own group. */
	team_id: string | null;
	name: string;
	members: ShapeMember[];
};

/**
 * The members by team, for the recipient control and the strip: the
 * factory lead on its own, then each team with its lead first. With one
 * team, one group of every member in the factory's order.
 */
export function team_groups(
	shape: TeamShape,
	factory_name: string,
): TeamGroup[] {
	if (!has_teams(shape))
		return [
			{
				team_id: shape.teams[0]?.id ?? null,
				name: shape.teams[0]?.name ?? '',
				members: [...shape.members],
			},
		];

	const lead = factory_lead_of(shape);

	return [
		...(lead
			? [{ team_id: null, name: factory_name, members: [lead] }]
			: []),
		...shape.teams.map((team) => ({
			team_id: team.id,
			name: team.name,
			members: team_members(shape, team.id),
		})),
	];
}

/** A member as the composers and pickers pass it around. */
export type PickMember = {
	readonly id: string;
	readonly name: string;
	readonly role?: FactoryRole;
	readonly team_id?: string | null;
};

/** The shape of a factory from its teams and the members a composer has. */
export const shape_of = (
	teams: readonly ShapeTeam[],
	members: readonly PickMember[],
): TeamShape => ({
	teams,
	members: members.map((member) => ({
		agent_id: member.id,
		name: member.name,
		role: member.role ?? 'member',
		team_id: member.team_id ?? null,
	})),
});

/**
 * The team a set of recipients addresses as a whole: with teams, when
 * the only recipient is a team's lead. Undefined otherwise.
 */
export function addressed_team(
	shape: TeamShape,
	recipients: readonly string[],
) {
	if (!has_teams(shape) || recipients.length !== 1) return undefined;

	return room_mentions(shape, null).teams.find(
		(team) => team.lead_agent_id === recipients[0],
	);
}

/** A team's place in the factory's order, for its colour; -1 for the leads. */
export const team_position = (
	shape: TeamShape,
	team_id: string | null,
) => shape.teams.findIndex((team) => team.id === team_id);

/**
 * What `@lead`, `@all`, `@factory` and `@<team>` mean in a composer of
 * the room `room_team_id`; undefined with one team, where they mean
 * what they always have (mentions.ts without a scope).
 */
export function composer_scope(
	teams: readonly ShapeTeam[],
	members: readonly PickMember[],
	room_team_id: string | null,
) {
	const shape = shape_of(teams, members);

	return has_teams(shape)
		? room_mentions(shape, room_team_id)
		: undefined;
}

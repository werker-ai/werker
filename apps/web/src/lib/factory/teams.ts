import { mention_handle } from '#lib/mentions.js';

/**
 * Who leads whom in a factory, as the web app needs it for mentions,
 * the recipient control and the status strip. The same rules as
 * `packages/rules/src/teams/shape.ts`, which the web app may not import
 * (tools/checks/policy.ts): keep the two in step.
 *
 * With one team the factory lead leads it and nothing here changes how
 * a factory looks: one group, `@lead` the lead, `@all` everyone.
 */

export type ShapeTeam = {
	readonly id: string;
	readonly name: string;
};

export type ShapeMember = {
	readonly agent_id: string;
	readonly name: string;
	readonly role: string;
	/** Null only for the factory lead. */
	readonly team_id: string | null;
};

export type TeamShape = {
	readonly teams: readonly ShapeTeam[];
	readonly members: readonly ShapeMember[];
};

/** A team's name as typed after `@`: the same rule as a member's. */
export const team_handle = mention_handle;

export const has_teams = (shape: TeamShape) => shape.teams.length > 1;

export const factory_lead_of = (shape: TeamShape) =>
	shape.members.find((member) => member.role === 'lead');

/** A team's lead: its team lead, or the factory lead with one team. */
export function team_lead_of(shape: TeamShape, team_id: string) {
	if (!has_teams(shape)) return factory_lead_of(shape);

	return shape.members.find(
		(member) =>
			member.role === 'team_lead' && member.team_id === team_id,
	);
}

/** The members of a team, its lead first. */
export function team_members(shape: TeamShape, team_id: string) {
	const lead = team_lead_of(shape, team_id);

	return [
		...(lead ? [lead] : []),
		...shape.members.filter(
			(member) =>
				member.role === 'member' && member.team_id === team_id,
		),
	];
}

/** The factory lead and every team lead (only the factory lead with one team). */
export const leads_of = (shape: TeamShape) =>
	shape.members.filter(
		(member) =>
			member.role === 'lead' ||
			(has_teams(shape) && member.role === 'team_lead'),
	);

/** Who a room is for: everyone, its team, or the leads. */
export function room_scope(
	shape: TeamShape,
	room_team_id: string | null,
) {
	if (!has_teams(shape)) return [...shape.members];

	if (room_team_id === null) return leads_of(shape);

	return team_members(shape, room_team_id);
}

/** One team as `@` addresses it: through its lead. */
export type TeamMention = {
	readonly team_id: string;
	readonly name: string;
	readonly handle: string;
	readonly lead_agent_id: string | null;
	readonly lead_name: string;
};

/** What `@lead`, `@all`, `@factory` and `@<team>` mean in a room. */
export type RoomMentions = {
	readonly lead: string | null;
	readonly all: readonly string[];
	readonly factory: string | null;
	readonly teams: readonly TeamMention[];
};

/**
 * The room-wide mentions of a room: `@lead` its lead (the team lead in
 * a team's room, the factory lead in the leads' room), `@all` its team
 * or the leads, `@factory` the factory lead and `@<team>` each team's
 * lead. With one team there are no team mentions and no `@factory`.
 */
export function room_mentions(
	shape: TeamShape,
	room_team_id: string | null,
): RoomMentions {
	const factory_lead = factory_lead_of(shape)?.agent_id ?? null;
	const in_team = room_team_id !== null && has_teams(shape);

	const lead = in_team
		? (team_lead_of(shape, room_team_id)?.agent_id ?? null)
		: factory_lead;

	const teams = has_teams(shape)
		? shape.teams.map((team) => {
				const team_lead = team_lead_of(shape, team.id);

				return {
					team_id: team.id,
					name: team.name,
					handle: team_handle(team.name),
					lead_agent_id: team_lead?.agent_id ?? null,
					lead_name: team_lead?.name ?? '',
				};
			})
		: [];

	return {
		lead,
		all: room_scope(shape, room_team_id).map(
			(member) => member.agent_id,
		),
		factory: has_teams(shape) ? factory_lead : null,
		teams,
	};
}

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
	readonly role?: string;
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

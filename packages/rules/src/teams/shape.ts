import type { FactoryRole } from '@werkerai/domain';

/**
 * Who leads whom in a factory, and so who may talk to whom
 * (apps/site/src/content/docs/engineering/factory-rooms.md "Teams"). One rule set for the runtime tools,
 * the room's readers and the web app's mentions:
 *
 * - The factory lead leads the factory. With one team it also leads
 *   that team, which then has no lead of its own: such a factory works
 *   as factories did before teams.
 * - With two or more teams each team has one team lead. The factory
 *   lead talks to the team leads; a team lead talks to its own members,
 *   the factory lead and the other team leads; a member talks to its
 *   own team (its lead included).
 */

export type ShapeTeam = {
	readonly id: string;
	readonly name: string;
};

export type ShapeMember = {
	readonly agent_id: string;
	readonly name: string;
	readonly role: FactoryRole;
	/** Null only for the factory lead. */
	readonly team_id: string | null;
};

/** A factory's teams in order and its members. */
export type TeamShape = {
	readonly teams: readonly ShapeTeam[];
	readonly members: readonly ShapeMember[];
};

/** Mentions every room understands, so no team may take them. */
export const reserved_handles = [
	'lead',
	'all',
	'everyone',
	'factory',
] as const;

/** A name as typed after `@`: spaces as hyphens, lower case. */
export const mention_handle = (name: string) =>
	name.trim().replace(/\s+/g, '-').toLowerCase();

/**
 * Whether the factory has more than one team. Any shape with teams
 * will do: a saved factory's, or the team board's while it is edited.
 */
export const has_teams = (shape: {
	readonly teams: readonly unknown[];
}) => shape.teams.length > 1;

/** The factory lead, of any shape whose members have roles. */
export const factory_lead_of = <
	M extends { readonly role: FactoryRole },
>(shape: {
	readonly members: readonly M[];
}) => shape.members.find((member) => member.role === 'lead');

/**
 * The lead of a team: its team lead, or the factory lead when the
 * factory has only one team.
 */
export function team_lead_of(shape: TeamShape, team_id: string) {
	if (!has_teams(shape)) return factory_lead_of(shape);

	return shape.members.find(
		(member) =>
			member.role === 'team_lead' && member.team_id === team_id,
	);
}

/**
 * The team a member is in. The factory lead is in the only team when
 * there is one, and in none (null) when there are more.
 */
export function team_of(shape: TeamShape, agent_id: string) {
	const member = shape.members.find(
		(item) => item.agent_id === agent_id,
	);

	if (!member) return null;

	if (member.role === 'lead')
		return has_teams(shape) ? null : (shape.teams[0]?.id ?? null);

	return member.team_id;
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

const is_lead = (shape: TeamShape, member: ShapeMember) =>
	leads_of(shape).some((lead) => lead.agent_id === member.agent_id);

const team_name = (shape: TeamShape, team_id: string | null) =>
	shape.teams.find((team) => team.id === team_id)?.name ?? '';

/**
 * Why `from` may not ask `to` directly, as a sentence the model can act
 * on; null when it may. Asking oneself is refused too.
 */
export function ask_refusal(
	shape: TeamShape,
	from_id: string,
	to_id: string,
): string | null {
	const from = shape.members.find(
		(item) => item.agent_id === from_id,
	);

	const to = shape.members.find((item) => item.agent_id === to_id);

	if (!from || !to)
		return `No such member in this factory: ${to_id}.`;

	if (from_id === to_id) return 'You cannot ask yourself.';

	if (!has_teams(shape)) return null;

	// Leads talk to each other across teams.
	if (is_lead(shape, from) && is_lead(shape, to)) return null;

	const from_team = team_of(shape, from_id);
	const to_team = team_of(shape, to_id);

	if (from.role === 'lead') {
		const lead = team_lead_of(shape, to_team ?? '');

		return `As the factory lead you talk to the team leads, not to their members: ask ${lead?.name ?? 'the team lead'} (${lead?.agent_id ?? ''}) of ${team_name(shape, to_team)} instead.`;
	}

	if (from_team === to_team) return null;

	if (from.role === 'team_lead') {
		const lead = team_lead_of(shape, to_team ?? '');

		return `${to.name} is in ${team_name(shape, to_team)}, not your team: ask its lead ${lead?.name ?? ''} (${lead?.agent_id ?? ''}) instead.`;
	}

	const own = team_lead_of(shape, from_team ?? '');

	return `${to.name} is in another team. Members talk within their own team: ask your lead ${own?.name ?? ''} (${own?.agent_id ?? ''}) to take it to them.`;
}

/** The members `from` may ask directly, in the factory's order. */
export const askable = (shape: TeamShape, from_id: string) =>
	shape.members.filter(
		(member) => ask_refusal(shape, from_id, member.agent_id) === null,
	);

/**
 * The team a room belongs to from who is in it: the only team, or the
 * team every one of them is in (its lead counts as in it); null when
 * they span teams or include the factory lead (a room of the leads).
 */
export function room_team(
	shape: TeamShape,
	agent_ids: readonly string[],
): string | null {
	if (!has_teams(shape)) return shape.teams[0]?.id ?? null;

	const teams = new Set(agent_ids.map((id) => team_of(shape, id)));

	if (teams.size !== 1) return null;

	return [...teams][0] ?? null;
}

/**
 * Who in a room reads along with what is said in it: its team's
 * members for a team's room, the leads for a room of the leads. A lead
 * of another team who was asked into a room answers there but does not
 * read along, so a message in one team's room never wakes another team.
 */
export function room_readers(
	shape: TeamShape,
	room_team_id: string | null,
	participants: readonly string[],
): string[] {
	const scope = room_scope(shape, room_team_id).map(
		(member) => member.agent_id,
	);

	return participants.filter((id) => scope.includes(id));
}

/**
 * Who a room is for: everyone with one team; with more, the team's
 * members (its lead first) for a team's room, the leads otherwise.
 */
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
	/** What is typed after `@`. */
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
 * What the room-wide mentions mean in a room: `@lead` is the room's
 * lead (the team lead in a team's room, the factory lead in the leads'
 * room), `@all` its team or the leads, `@factory` the factory lead, and
 * `@<team>` each team through its lead. With one team there are no team
 * mentions and `@factory` is not offered.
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

	const all = room_scope(shape, room_team_id);

	const teams: TeamMention[] = has_teams(shape)
		? shape.teams.map((team) => {
				const team_lead = team_lead_of(shape, team.id);

				return {
					team_id: team.id,
					name: team.name,
					handle: mention_handle(team.name),
					lead_agent_id: team_lead?.agent_id ?? null,
					lead_name: team_lead?.name ?? '',
				};
			})
		: [];

	return {
		lead,
		all: all.map((member) => member.agent_id),
		factory: has_teams(shape) ? factory_lead : null,
		teams,
	};
}

/** What a message typed after each `@`, in lower case. */
const typed_handles = (text: string) =>
	new Set(
		[...text.matchAll(/(?:^|[\s(])@([\p{L}\p{N}_-]+)/gu)].map(
			(match) => (match[1] ?? '').toLowerCase(),
		),
	);

/**
 * The members a message in a room addresses, as agent IDs in the
 * factory's order: each `@<member>` by its handle, and what
 * `room_mentions` says the room-wide ones mean there (`@all` or
 * `@everyone`, `@lead`, `@factory`, `@<team>` through its lead). The
 * same meanings as the web app's `mentioned_members` with a room's
 * scope; with one team `@all` is everyone and `@lead` the factory lead.
 */
export function mentioned_ids(
	text: string,
	shape: TeamShape,
	room_team_id: string | null,
): string[] {
	const typed = typed_handles(text);
	const scope = room_mentions(shape, room_team_id);
	const meant = new Set<string>();

	for (const member of shape.members)
		if (typed.has(mention_handle(member.name)))
			meant.add(member.agent_id);

	if (typed.has('all') || typed.has('everyone'))
		for (const id of scope.all) meant.add(id);

	if (typed.has('lead') && scope.lead) meant.add(scope.lead);

	if (typed.has('factory') && scope.factory) meant.add(scope.factory);

	for (const team of scope.teams)
		if (typed.has(team.handle) && team.lead_agent_id)
			meant.add(team.lead_agent_id);

	return shape.members.flatMap((member) =>
		meant.has(member.agent_id) ? [member.agent_id] : [],
	);
}

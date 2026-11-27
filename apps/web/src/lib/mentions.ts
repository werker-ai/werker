import type { RoomMentions } from '#lib/factory/teams.js';

/** A member's handle as typed after `@`: its name with spaces as hyphens. */
export const mention_handle = (name: string) =>
	name.trim().replace(/\s+/g, '-').toLowerCase();

/**
 * The members a message mentions by `@handle`, as agent IDs in the
 * team's order. Without `scope`, `@all` and `@everyone` mention every
 * member and `@lead` the lead whatever it is called. With a room's
 * `scope` (factory/teams.ts `room_mentions`), `@all` is the room's
 * team or the leads, `@lead` the room's lead, `@factory` the factory
 * lead and `@<team>` that team's lead.
 */
export function mentioned_members(
	text: string,
	members: readonly { id: string; name: string; role?: string }[],
	scope?: RoomMentions,
): string[] {
	const typed = new Set(
		[...text.matchAll(/(?:^|[\s(])@([\p{L}\p{N}_-]+)/gu)].map(
			(match) => (match[1] ?? '').toLowerCase(),
		),
	);

	const meant = new Set(
		members.flatMap((member) =>
			typed.has(mention_handle(member.name)) ? [member.id] : [],
		),
	);

	for (const id of scoped(typed, members, scope)) meant.add(id);

	return members.flatMap((member) =>
		meant.has(member.id) ? [member.id] : [],
	);
}

/** Who the room-wide handles typed address. */
function scoped(
	typed: ReadonlySet<string>,
	members: readonly { id: string; role?: string }[],
	scope: RoomMentions | undefined,
): string[] {
	const everyone = typed.has('all') || typed.has('everyone');

	if (!scope) {
		if (everyone) return members.map((member) => member.id);

		return typed.has('lead')
			? members.flatMap((member) =>
					member.role === 'lead' ? [member.id] : [],
				)
			: [];
	}

	return [
		...(everyone ? scope.all : []),
		...(typed.has('lead') && scope.lead ? [scope.lead] : []),
		...(typed.has('factory') && scope.factory ? [scope.factory] : []),
		...scope.teams.flatMap((team) =>
			typed.has(team.handle) && team.lead_agent_id
				? [team.lead_agent_id]
				: [],
		),
	];
}

/**
 * Recipients after the text changed: members newly mentioned are
 * added. A mention deleted again leaves its member addressed, so
 * editing the text never silently drops someone the user picked.
 */
export function with_new_mentions(
	recipients: readonly string[],
	before: readonly string[],
	now: readonly string[],
	members: readonly { id: string }[],
): string[] {
	const added = now.filter((id) => !before.includes(id));

	return added.length
		? members.flatMap((member) =>
				recipients.includes(member.id) || added.includes(member.id)
					? [member.id]
					: [],
			)
		: [...recipients];
}

import type { RoomMentions } from '#lib/factory/teams.js';
import { mention_handle } from '#lib/mentions.js';
import { room_menu_copy } from '#lib/messaging.js';
import type { MenuGroup, MenuOption } from '#lib/trigger-menu.js';

/**
 * What the `@` and `/` menus of a factory conversation's composer
 * offer. A mention is typed into the message as `@handle`, which
 * addresses the member as typing it always has (mentions.ts); a
 * command is carried out and is not part of the message.
 */

export type RoomAction = 'mention' | 'status' | 'stop';

export type RoomOption = MenuOption & { action: RoomAction };

type Member = { id: string; name: string; role?: string };

const mention = (
	id: string,
	label: string,
	handle: string,
	hint = `@${handle}`,
) => ({
	id,
	label,
	handle,
	hint,
	action: 'mention' as const,
});

const member_option = (member: Member) =>
	mention(
		`member-${member.id}`,
		member.name,
		mention_handle(member.name),
	);

/**
 * The `@` menu: each member by name, then `@lead` and `@all`. With a
 * room's `scope` in a factory of several teams (factory/teams.ts
 * `room_mentions`): the room's own members, then each team by its
 * handle (it goes to the team's lead), then `@lead`, `@all` and
 * `@factory` as the room means them.
 */
export function member_groups(
	members: readonly Member[],
	scope?: RoomMentions,
): MenuGroup<RoomOption>[] {
	if (!members.length) return [];

	if (scope?.teams.length) return team_groups(members, scope);

	return [
		{
			heading: room_menu_copy.members,
			options: [
				...members.map(member_option),
				...(members.some((member) => member.role === 'lead')
					? [mention('lead', room_menu_copy.lead, 'lead')]
					: []),
				mention('all', room_menu_copy.all, 'all'),
			],
		},
	];
}

function team_groups(
	members: readonly Member[],
	scope: RoomMentions,
): MenuGroup<RoomOption>[] {
	const room = members.filter((member) =>
		scope.all.includes(member.id),
	);

	return [
		{
			heading: room_menu_copy.members,
			options: room.map(member_option),
		},
		{
			heading: room_menu_copy.teams,
			options: scope.teams.map((team) =>
				mention(
					`team-${team.team_id}`,
					team.name,
					team.handle,
					room_menu_copy.via(team.handle, team.lead_name),
				),
			),
		},
		{
			heading: room_menu_copy.room,
			options: [
				...(scope.lead
					? [mention('lead', room_menu_copy.lead, 'lead')]
					: []),
				mention('all', room_menu_copy.all, 'all'),
				...(scope.factory
					? [mention('factory', room_menu_copy.factory, 'factory')]
					: []),
			],
		},
	].filter((group) => group.options.length > 0);
}

/**
 * The `@` handles that address someone in a room, which the text box
 * shows as badges: each member's, `@lead` when there is a lead, and
 * `@all` and `@everyone` (mentions.ts). With a room's `scope`, each
 * team's handle and `@factory` too.
 */
export function member_handles(
	members: readonly { name: string; role?: string }[],
	scope?: RoomMentions,
): string[] {
	if (!members.length) return [];

	const lead = scope
		? !!scope.lead
		: members.some((member) => member.role === 'lead');

	return [
		...members.map((member) => mention_handle(member.name)),
		...(lead ? ['lead'] : []),
		'all',
		'everyone',
		...(scope?.factory ? ['factory'] : []),
		...(scope?.teams.map((team) => team.handle) ?? []),
	];
}

/**
 * The `/` menu: `/status` asks the lead for a report; `/stop`, where
 * the composer can stop the room, stops the team's work in it.
 */
export function room_command_groups(can: {
	status: boolean;
	stop: boolean;
}): MenuGroup<RoomOption>[] {
	const options: RoomOption[] = [
		...(can.status
			? [
					{
						id: 'command-status',
						label: '/status',
						handle: 'status',
						hint: room_menu_copy.status,
						action: 'status' as const,
					},
				]
			: []),
		...(can.stop
			? [
					{
						id: 'command-stop',
						label: '/stop',
						handle: 'stop',
						hint: room_menu_copy.stop,
						action: 'stop' as const,
					},
				]
			: []),
	];

	return options.length
		? [{ heading: room_menu_copy.commands, options }]
		: [];
}

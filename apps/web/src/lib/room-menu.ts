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

/** The `@` menu: each member by name, then `@lead` and `@all`. */
export function member_groups(
	members: readonly { id: string; name: string; role?: string }[],
): MenuGroup<RoomOption>[] {
	if (!members.length) return [];

	const mention = (id: string, label: string, handle: string) => ({
		id,
		label,
		handle,
		hint: `@${handle}`,
		action: 'mention' as const,
	});

	return [
		{
			heading: room_menu_copy.members,
			options: [
				...members.map((member) =>
					mention(
						`member-${member.id}`,
						member.name,
						mention_handle(member.name),
					),
				),
				...(members.some((member) => member.role === 'lead')
					? [mention('lead', room_menu_copy.lead, 'lead')]
					: []),
				mention('all', room_menu_copy.all, 'all'),
			],
		},
	];
}

/**
 * The `@` handles that address someone in a room, which the text box
 * shows as badges: each member's, `@lead` when there is a lead, and
 * `@all` and `@everyone` (mentions.ts).
 */
export function member_handles(
	members: readonly { name: string; role?: string }[],
): string[] {
	if (!members.length) return [];

	return [
		...members.map((member) => mention_handle(member.name)),
		...(members.some((member) => member.role === 'lead')
			? ['lead']
			: []),
		'all',
		'everyone',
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

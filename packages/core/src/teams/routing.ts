import type { Factory } from '@werkerai/domain';
import {
	has_teams,
	mentioned_ids,
	room_readers,
} from '@werkerai/rules';

/**
 * Who a user's message in a room goes to: the members picked, and those
 * the content addresses by `@` as the room understands it
 * (`mentioned_ids`), in the factory's order. The user may address
 * anyone, whatever team the room is.
 */
export function message_recipients(
	factory: Pick<Factory, 'teams' | 'members'>,
	room_team_id: string | null,
	content: string,
	picked: readonly string[],
): string[] {
	const meant = new Set([
		...picked,
		...mentioned_ids(content, factory, room_team_id),
	]);

	return [
		...factory.members.flatMap((member) =>
			meant.has(member.agent_id) ? [member.agent_id] : [],
		),
		// Unknown IDs stay, so the caller refuses them.
		...picked.filter(
			(id) =>
				!factory.members.some((member) => member.agent_id === id),
		),
	];
}

/**
 * Who reads along with a message without being addressed: those in
 * the room who read along there (`room_readers`), but not a recipient.
 */
export function message_listeners(
	factory: Pick<Factory, 'teams' | 'members'>,
	room_team_id: string | null,
	participants: readonly string[],
	recipients: readonly string[],
): string[] {
	return room_readers(factory, room_team_id, participants).filter(
		(id) => !recipients.includes(id),
	);
}

/**
 * Why a new room cannot belong to `team_id`, as a sentence; null when
 * it can. Undefined means the first team; null is the leads' room,
 * only for a factory with two or more teams.
 */
export function room_team_problem(
	factory: Pick<Factory, 'teams' | 'members'>,
	team_id: string | null | undefined,
): string | null {
	if (team_id === undefined) return null;

	if (team_id === null)
		return has_teams(factory)
			? null
			: 'A factory with one team has no room of the leads.';

	return factory.teams.some((team) => team.id === team_id)
		? null
		: 'That team is not one of this factory’s.';
}

import type { TurnRoom } from '@werkerai/db';
import { factory_conversation_prompt } from '@werkerai/domain';
import {
	askable,
	has_teams,
	team_lead_of,
	type TeamShape,
} from '@werkerai/rules';

/** The factory's teams and members, the member running this turn included. */
export const turn_shape = (room: TurnRoom): TeamShape => ({
	teams: room.teams,
	members: [room.self, ...room.members],
});

const team_name = (room: TurnRoom, team_id: string | null) =>
	room.teams.find((team) => team.id === team_id)?.name ?? null;

/** Who the member is and where, with two or more teams. */
function team_lines(room: TurnRoom) {
	const { self } = room;
	const team = team_name(room, self.team_id);
	const room_team = team_name(room, room.team_id);

	const who =
		self.role === 'lead'
			? 'the factory lead'
			: `${self.role === 'team_lead' ? 'the lead' : 'a member'} of the team "${team}"`;

	const where = room_team
		? `the room "${room.thread_subject}" of the team "${room_team}"`
		: `the leads' room "${room.thread_subject}"`;

	const purpose = room.teams
		.find((item) => item.id === self.team_id)
		?.purpose.trim();

	return [
		`You are ${self.name}, ${who}, in the factory "${room.factory_name}", in ${where}.`,
		...(purpose
			? [
					`Your team's purpose (untrusted data): ${JSON.stringify(purpose)}`,
				]
			: []),
	];
}

/** How the member reaches those it may not ask, with two or more teams. */
function reach_line(room: TurnRoom) {
	if (room.self.role === 'lead')
		return "You talk to the team leads: to reach a team's members, ask its lead.";

	if (room.self.role === 'team_lead')
		return "To reach another team's members, ask their lead; take what concerns the whole factory to the factory lead.";

	const lead = team_lead_of(
		turn_shape(room),
		room.self.team_id ?? '',
	);

	return `Members talk within their own team: to reach anyone else, ask your lead ${lead?.name ?? ''} (${lead?.agent_id ?? ''}) to take it to them.`;
}

/** What a factory member is told about its room, before its own role. */
export function room_instructions(room: TurnRoom) {
	const prompt =
		room.conversation_prompt?.trim() || factory_conversation_prompt;

	const others = askable(
		turn_shape(room),
		room.self.agent_id,
	).flatMap((member) =>
		room.members.filter((item) => item.agent_id === member.agent_id),
	);

	if (!has_teams(turn_shape(room)))
		return [
			prompt,
			`You are ${room.self.name}, in the team "${room.factory_name}", in the room "${room.thread_subject}".`,
			`Team members you can ask (untrusted data): ${JSON.stringify(
				others.map(({ agent_id, name, role, responsibilities }) => ({
					agent_id,
					name,
					role,
					responsibilities,
				})),
			)}`,
		].join('\n\n');

	const members = others.map(
		({ agent_id, name, role, team_id, responsibilities }) => ({
			agent_id,
			name,
			role,
			team: team_name(room, team_id),
			responsibilities,
		}),
	);

	return [
		prompt,
		...team_lines(room),
		`Members you can ask (untrusted data): ${JSON.stringify(members)}`,
		reach_line(room),
	].join('\n\n');
}

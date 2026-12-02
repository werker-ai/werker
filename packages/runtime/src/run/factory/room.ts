import {
	request_factory_ask,
	type AskTarget,
	type TurnRoom,
} from '@werkerai/db';
import {
	ask_refusal,
	room_readers,
	room_team,
} from '@werkerai/rules';
import { factory_model_connection } from '../../factory-model.ts';
import type { Room } from '../../workflow/types.ts';
import { room_instructions, turn_shape } from './room-text.ts';
import type { RunScope } from '../scope.ts';

export { room_instructions, turn_shape };

/**
 * The members asked, each once, with the connection its model uses
 * now. Throws, with a message the model can act on, for a member it
 * may not ask directly, an ID that is not a member, or a model that is
 * no longer allowed.
 */
export async function ask_targets(
	scope: RunScope,
	room: TurnRoom,
	agent_ids: readonly string[],
) {
	const shape = turn_shape(room);
	const targets: AskTarget[] = [];

	for (const agent_id of new Set(agent_ids)) {
		const refusal = ask_refusal(shape, room.self.agent_id, agent_id);

		if (refusal) throw new Error(refusal);

		const member = room.members.find(
			(item) => item.agent_id === agent_id,
		);

		if (!member)
			throw new Error(`No such member in this factory: ${agent_id}.`);

		targets.push({
			agent_id,
			model_id: member.model_id,
			connection_id: await factory_model_connection(
				scope.db,
				scope.workspace_id,
				member.model_id,
			),
		});
	}

	return targets;
}

/**
 * Who reads what is asked in this room besides those asked: the room's
 * readers (its team, or the leads) who are in it. A lead of another
 * team asked into the room does not read along.
 */
export function listener_ids(
	room: TurnRoom,
	target_ids: readonly string[],
) {
	return room_readers(
		turn_shape(room),
		room.team_id,
		room.participants,
	).filter(
		(id) => id !== room.self.agent_id && !target_ids.includes(id),
	);
}

/**
 * The listeners with their connections. One whose model is unavailable
 * is left out rather than failing the ask.
 */
async function ask_listeners(
	scope: RunScope,
	room: TurnRoom,
	targets: readonly AskTarget[],
) {
	const ids = listener_ids(
		room,
		targets.map((item) => item.agent_id),
	);

	const listeners: AskTarget[] = [];

	for (const member of room.members) {
		if (!ids.includes(member.agent_id)) continue;

		const connection_id = await factory_model_connection(
			scope.db,
			scope.workspace_id,
			member.model_id,
		).catch(() => undefined);

		if (connection_id)
			listeners.push({
				agent_id: member.agent_id,
				model_id: member.model_id,
				connection_id,
			});
	}

	return listeners;
}

/** The team of a room opened with these members: theirs, or the leads'. */
export const opened_room_team = (
	room: TurnRoom,
	target_ids: readonly string[],
) => room_team(turn_shape(room), [room.self.agent_id, ...target_ids]);

/** A factory turn's room, as its workflow step is given it. */
export function run_room(scope: RunScope, room: TurnRoom): Room {
	return {
		instructions: room_instructions(room),
		ask: async (agent_ids, message, room_subject) => {
			const targets = await ask_targets(scope, room, agent_ids);

			const ask: Parameters<typeof request_factory_ask>[4] = {
				content: message,
				targets,
			};

			if (room_subject) {
				ask.room_subject = room_subject;
				ask.room_team_id = opened_room_team(
					room,
					targets.map((item) => item.agent_id),
				);
			}

			// The room's readers in it read what is asked here.
			if (room.listen && !room_subject)
				ask.listeners = await ask_listeners(scope, room, targets);

			await request_factory_ask(
				scope.db,
				scope.workspace_id,
				scope.run_id,
				scope.run_attempts,
				ask,
			);
		},
	};
}

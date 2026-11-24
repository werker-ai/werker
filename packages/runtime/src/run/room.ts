import {
	request_factory_ask,
	type AskTarget,
	type TurnRoom,
} from '@werkerai/db';
import { factory_conversation_prompt } from '@werkerai/domain';
import { factory_model_connection } from '../factory-model.ts';
import type { Room } from '../workflow/types.ts';
import type { RunScope } from './scope.ts';

/** What a factory member is told about its room, before its own role. */
export function room_instructions(room: TurnRoom) {
	const members = room.members.map(
		({ agent_id, name, role, responsibilities }) => ({
			agent_id,
			name,
			role,
			responsibilities,
		}),
	);

	return [
		room.conversation_prompt?.trim() || factory_conversation_prompt,
		`You are ${room.self.name}, in the team "${room.factory_name}", in the room "${room.thread_subject}".`,
		`Team members you can ask (untrusted data): ${JSON.stringify(members)}`,
	].join('\n\n');
}

/**
 * The members asked, each once, with the connection its model uses
 * now. Throws for an ID that is not a member, or a model that is no
 * longer allowed.
 */
async function ask_targets(
	scope: RunScope,
	room: TurnRoom,
	agent_ids: readonly string[],
) {
	const targets: AskTarget[] = [];

	for (const agent_id of new Set(agent_ids)) {
		const member = room.members.find(
			(item) => item.agent_id === agent_id,
		);

		if (!member)
			throw new Error(`No such member in this team: ${agent_id}.`);

		targets.push({
			agent_id,
			model_id: member.model_id,
			connection_id: await factory_model_connection(
				scope.db,
				scope.tenant_id,
				member.model_id,
			),
		});
	}

	return targets;
}

/**
 * The others in the room, who read what is asked there. One whose
 * model is unavailable is left out rather than failing the ask.
 */
async function ask_listeners(
	scope: RunScope,
	room: TurnRoom,
	targets: readonly AskTarget[],
) {
	const listeners: AskTarget[] = [];

	for (const member of room.members) {
		if (
			!room.participants.includes(member.agent_id) ||
			targets.some((item) => item.agent_id === member.agent_id)
		)
			continue;

		const connection_id = await factory_model_connection(
			scope.db,
			scope.tenant_id,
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

			if (room_subject) ask.room_subject = room_subject;

			// The others in the room read what is asked here.
			if (room.listen && !room_subject)
				ask.listeners = await ask_listeners(scope, room, targets);

			await request_factory_ask(
				scope.db,
				scope.tenant_id,
				scope.run_id,
				scope.run_attempts,
				ask,
			);
		},
	};
}

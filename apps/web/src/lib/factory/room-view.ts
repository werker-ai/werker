import { room_copy } from '#lib/messaging.js';
import type {
	FactoryMessage,
	FactoryTurn,
	RunOutcomeLabel,
} from '@werkerai/domain';
import type { MemberMark } from './marks.ts';

/** How a turn ended without a reply to show, under the message it answers. */
export type EndedTurn = {
	run_id: string;
	member: MemberMark | undefined;
	state: 'failed' | 'cancelled' | 'empty';
};

/** A room's message as the room page shows it. */
export type RoomMessage = FactoryMessage & {
	is_user: boolean;
	/** The member who wrote it; undefined for the person. */
	member: MemberMark | undefined;
	/** "you", "everyone" or the members' names. */
	to: string;
	/** The members it addresses, by mark, for the compact fold lines. */
	to_marks: (MemberMark | undefined)[];
	ended: EndedTurn[];
	/** What the turn that wrote it came to; null when unlabelled. */
	outcome: RunOutcomeLabel | null;
};

/**
 * A turn that has ended with nothing posted, as its message says it:
 * failed, stopped, or finished without replying. A member that read
 * along and stayed quiet has nothing to say; work in progress and
 * questions show in the room's live rows instead.
 */
export function ended_state(
	turn: FactoryTurn,
	replied: ReadonlySet<string | null>,
): EndedTurn['state'] | undefined {
	if (turn.status === 'failed') return 'failed';

	if (turn.listening) return undefined;

	if (turn.status === 'cancelled') return 'cancelled';

	if (turn.status === 'done' && !replied.has(turn.run_id))
		return 'empty';

	return undefined;
}

/** Who a message is to, as its header says it. */
function addressed(
	message: FactoryMessage,
	marks: ReadonlyMap<string, MemberMark>,
) {
	if (message.author === 'agent' && !message.recipients.length)
		return room_copy.you;

	if (
		message.author === 'user' &&
		marks.size > 1 &&
		[...marks.keys()].every((id) => message.recipients.includes(id))
	)
		return room_copy.everyone;

	return message.recipients
		.map((id) => marks.get(id)?.name ?? id.slice(0, 8))
		.join(', ');
}

/** A room's messages with their authors, addressees and ended turns. */
export function room_messages(
	messages: readonly FactoryMessage[],
	turns: readonly FactoryTurn[],
	marks: ReadonlyMap<string, MemberMark>,
): RoomMessage[] {
	const replied = new Set(messages.map((message) => message.run_id));

	return messages.map((message) => ({
		...message,
		is_user: message.author === 'user',
		member: message.author_agent_id
			? marks.get(message.author_agent_id)
			: undefined,
		to: addressed(message, marks),
		to_marks: message.recipients.map((id) => marks.get(id)),
		outcome:
			turns.find((turn) => turn.run_id === message.run_id)?.outcome ??
			null,
		ended: turns.flatMap((turn) => {
			const state =
				turn.message_id === message.id
					? ended_state(turn, replied)
					: undefined;

			return state
				? [
						{
							run_id: turn.run_id,
							member: marks.get(turn.agent_id),
							state,
						},
					]
				: [];
		}),
	}));
}

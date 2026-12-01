/**
 * Which messages of a room the person reads in full, and which fold
 * into one line (apps/site/src/content/docs/engineering/factory-rooms.md, "What the room shows").
 *
 * A message is the person's when they wrote it, or when a member wrote
 * it to them: it addresses no member (a reply to a member who asked
 * addresses that member) and the first turn of its member's chain
 * answered the person's message. A follow-up turn continues an
 * earlier turn of the same member, so a follow-up that reports back is
 * the person's too. Everything else is between members: asks, replies
 * to an ask, and what a member reading along said about an ask.
 * Messages between members that come one after another fold into one
 * line. With several teams, leads asking each other or the factory
 * lead are members like any other: only what is to or from the person
 * stays unfolded.
 */

export type FoldMessage = {
	id: string;
	author: 'user' | 'agent';
	author_agent_id: string | null;
	recipients: readonly string[];
	run_id: string | null;
	created_at: string;
};

export type FoldTurn = {
	run_id: string;
	message_id: string;
	continues_run_id: string | null;
};

export type FeedItem<Message> =
	| { kind: 'message'; message: Message }
	| {
			kind: 'fold';
			/** The first folded message's ID, to key the fold by. */
			id: string;
			messages: Message[];
			/** When the work began: the message shown before the fold. */
			started_at: string;
			ended_at: string;
			/** The members who wrote in it, in the order they first did. */
			authors: string[];
	  };

/** The first turn of the chain a turn belongs to. */
function first_turn(
	turn: FoldTurn,
	turns: ReadonlyMap<string, FoldTurn>,
) {
	let current = turn;
	const seen = new Set<string>();

	while (current.continues_run_id && !seen.has(current.run_id)) {
		seen.add(current.run_id);

		const earlier = turns.get(current.continues_run_id);

		if (!earlier) break;
		current = earlier;
	}

	return current;
}

/** Whether a message is the person's to read in full. */
export function is_for_person(
	message: FoldMessage,
	messages: ReadonlyMap<string, FoldMessage>,
	turns: ReadonlyMap<string, FoldTurn>,
) {
	if (message.author === 'user') return true;

	if (message.recipients.length) return false;

	const turn = message.run_id ? turns.get(message.run_id) : undefined;

	// A member's message without its turn has nothing to say otherwise.
	if (!turn) return true;

	const answered = messages.get(first_turn(turn, turns).message_id);

	return !answered || answered.author === 'user';
}

/** A room's messages, in order, with each run between members folded. */
export function room_feed<Message extends FoldMessage>(
	messages: readonly Message[],
	turns: readonly FoldTurn[],
): FeedItem<Message>[] {
	const by_id = new Map(
		messages.map((message) => [message.id, message]),
	);

	const by_run = new Map(turns.map((turn) => [turn.run_id, turn]));
	const items: FeedItem<Message>[] = [];
	let shown: Message | undefined;

	for (const message of messages) {
		if (is_for_person(message, by_id, by_run)) {
			items.push({ kind: 'message', message });
			shown = message;
			continue;
		}

		const open = items.at(-1);

		if (open?.kind === 'fold') {
			open.messages.push(message);
			open.ended_at = message.created_at;

			if (
				message.author_agent_id &&
				!open.authors.includes(message.author_agent_id)
			)
				open.authors.push(message.author_agent_id);

			continue;
		}

		items.push({
			kind: 'fold',
			id: message.id,
			messages: [message],
			started_at: shown?.created_at ?? message.created_at,
			ended_at: message.created_at,
			authors: message.author_agent_id
				? [message.author_agent_id]
				: [],
		});
	}

	return items;
}

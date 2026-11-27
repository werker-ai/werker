import { parse_time } from '#lib/duration.js';
import type {
	FactoryActiveTurn,
	FactoryRoomState,
	FactoryStatus,
} from '@werkerai/domain';

/**
 * What one member is doing now, from its factory's status:
 *
 * - `needs_input`: a turn of it waits for the person's answer.
 * - `working`: a turn of it is running (`reading` when it only reads
 *   along). `about` is the room's subject when it answers the person,
 *   else the start of the member's message it answers.
 * - `waiting`: a turn of it is queued, or it waits for replies to what
 *   it asked (`waiting_on`).
 * - `idle`: none of those.
 *
 * The first that holds wins, in that order.
 */
export type MemberState =
	| {
			kind: 'needs_input';
			run_id: string;
			thread_id: string;
			subject: string;
	  }
	| {
			kind: 'working';
			run_id: string;
			thread_id: string;
			reading: boolean;
			started_at: string;
			/** The member it answers; null for the person. */
			answering: string | null;
			about: string;
	  }
	| {
			kind: 'waiting';
			thread_id: string;
			/** Empty when its turn is queued to start. */
			waiting_on: string[];
	  }
	| { kind: 'idle' };

/** The first line of a text, cut to `length` characters. */
export function short(text: string, length = 80) {
	// Markdown's markers are not words: "## Delivered" reads "Delivered".
	const line =
		text
			.split('\n')
			.map((part) =>
				part
					.replace(/^[#>*\-\s]+/, '')
					.replaceAll(/[*_`]/g, '')
					.trim(),
			)
			.find(Boolean) ?? '';

	return line.length > length
		? `${line.slice(0, length - 1).trimEnd()}…`
		: line;
}

function working(turn: FactoryActiveTurn): MemberState {
	const by = turn.answering.author_agent_id;

	return {
		kind: 'working',
		run_id: turn.run_id,
		thread_id: turn.thread_id,
		reading: turn.listening,
		started_at: turn.started_at ?? turn.queued_at,
		answering: by,
		about: short(by ? turn.answering.excerpt : turn.subject),
	};
}

/** What the member `agent_id` is doing now. */
export function member_state(
	agent_id: string,
	status: Pick<FactoryStatus, 'turns' | 'asks'>,
): MemberState {
	const own = status.turns.filter(
		(turn) => turn.agent_id === agent_id,
	);

	const asked = own.find((turn) => turn.status === 'needs_input');

	if (asked)
		return {
			kind: 'needs_input',
			run_id: asked.run_id,
			thread_id: asked.thread_id,
			subject: asked.subject,
		};

	const running = own.find((turn) => turn.status === 'running');

	if (running) return working(running);

	const queued = own.find((turn) => turn.status === 'queued');

	if (queued)
		return {
			kind: 'waiting',
			thread_id: queued.thread_id,
			waiting_on: [],
		};

	const ask = status.asks.find(
		(entry) => entry.agent_id === agent_id,
	);

	if (ask)
		return {
			kind: 'waiting',
			thread_id: ask.thread_id,
			waiting_on: ask.waiting_on,
		};

	return { kind: 'idle' };
}

/** The turns that wait for the person's answer, oldest first. */
export function open_questions(status: Pick<FactoryStatus, 'turns'>) {
	return status.turns.filter(
		(turn) => turn.status === 'needs_input' && turn.needs,
	);
}

/**
 * A room's state for its row: `waiting` when a turn waits for the
 * person, `working` while a turn is queued or running, `answered` when
 * the last message to or from the person is a member's. Null when the
 * person has the last word and nothing is going on.
 */
export function room_pill(room: FactoryRoomState | undefined) {
	if (!room) return null;

	if (room.waiting > 0) return 'waiting';

	if (room.working) return 'working';

	return room.last?.author_agent_id ? 'answered' : null;
}

/** Midnight where the page is, for the cost of today. */
export function local_midnight(now = new Date()) {
	const midnight = new Date(now);

	midnight.setHours(0, 0, 0, 0);

	return midnight.toISOString();
}

/** A time as hours and minutes, with the date when it is not today. */
export function at_time(value: string, now = new Date()) {
	const date = new Date(parse_time(value));

	if (Number.isNaN(date.valueOf())) return value;

	const time = date.toLocaleTimeString([], {
		hour: '2-digit',
		minute: '2-digit',
	});

	if (date.toDateString() === now.toDateString()) return time;

	return `${date.toLocaleDateString([], { month: 'short', day: 'numeric' })} ${time}`;
}

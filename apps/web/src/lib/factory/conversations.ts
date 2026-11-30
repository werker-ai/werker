import type {
	FactoryRoomState,
	FactoryThread,
} from '@werkerai/domain';
import { room_pill } from './status.ts';

export type ConversationGroup = {
	readonly kind: 'waiting' | 'working' | 'earlier';
	readonly threads: readonly FactoryThread[];
};

/**
 * A factory's conversations by what they need: those waiting for the
 * person, those being worked on, then the rest, the newest first in
 * each. A group with none is left out; an archived one is earlier.
 */
export function conversation_groups(
	threads: readonly FactoryThread[],
	rooms: ReadonlyMap<string, FactoryRoomState>,
): ConversationGroup[] {
	const kind_of = (thread: FactoryThread) => {
		const pill = room_pill(rooms.get(thread.id));

		return thread.status !== 'archived' &&
			(pill === 'waiting' || pill === 'working')
			? pill
			: 'earlier';
	};

	const newest = [...threads].reverse();

	return (['waiting', 'working', 'earlier'] as const).flatMap(
		(kind) => {
			const found = newest.filter(
				(thread) => kind_of(thread) === kind,
			);

			return found.length ? [{ kind, threads: found }] : [];
		},
	);
}

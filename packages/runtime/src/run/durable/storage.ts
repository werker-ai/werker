import type { Context } from '@earendil-works/chord/context';
import type { Id, Storage } from '@earendil-works/pi-durable';
import { durable_state, type DurableState } from '@werkerai/db';
import type { RunScope } from '../scope.ts';
import { commit_batches } from './commit.ts';
import { stored_id } from './ids.ts';
import { storage_reads, type Read } from './reads.ts';
import { with_retries } from './retry.ts';

/**
 * A run's Pi Durable storage in Postgres (`durable_state` in
 * @werkerai/db), for the claim the state was opened with: a write from
 * a claim that lost the run is refused. Database failures that pass
 * are retried. Ids continue from the stored ones.
 */
export async function open_durable_storage(
	state: DurableState,
	context: Context,
): Promise<Storage> {
	const metadata = await with_retries(context, () =>
		state.read((reads) => reads.metadata()),
	);

	let next_id = metadata?.next_id ?? 2;
	let closed = false;
	const underway = new Set<Promise<unknown>>();

	const track = <T>(call: () => Promise<T>) => {
		if (closed)
			return Promise.reject(new Error('Durable storage is closed'));

		const promise = call();
		underway.add(promise);
		void promise
			.finally(() => underway.delete(promise))
			.catch(() => {});

		return promise;
	};

	const read: Read = (call_context, fn) =>
		track(() => with_retries(call_context, () => state.read(fn)));

	return {
		...storage_reads(read),
		commit: (batches, receive, call_context) =>
			track(async () => {
				const committed = await with_retries(call_context, () =>
					state.write((writes) =>
						commit_batches(writes, batches, next_id),
					),
				);

				next_id = Math.max(next_id, committed.next_id);
				// The batches are durable once the transaction committed.
				committed.seqs.forEach((seq, index) => receive(index, seq));

				const stored = committed.seqs.length;

				return committed.refused === undefined
					? { kind: 'stored', stored }
					: {
							kind: 'refused',
							stored,
							refused: committed.refused.error,
						};
			}),
		async mintId<I extends Id<string>>() {
			if (closed) throw new Error('Durable storage is closed');

			if (!Number.isSafeInteger(next_id))
				throw new Error('ID space is exhausted');

			return stored_id<I>(next_id++);
		},
		async close() {
			closed = true;
			await Promise.allSettled(underway);
		},
	};
}

/** The durable storage of the run whose claim `scope` holds. */
export function run_storage(scope: RunScope) {
	return open_durable_storage(
		durable_state(
			scope.db,
			scope.workspace_id,
			scope.run_id,
			scope.run_attempts,
		),
		scope.context,
	);
}

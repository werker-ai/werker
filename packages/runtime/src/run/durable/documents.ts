import { apply, type Op } from '@earendil-works/chord/delta';
import {
	StorageRequestError,
	type DocumentAddress,
	type DocumentPoint,
	type DocumentRecord,
	type JsonObject,
	type StoredDocument,
} from '@earendil-works/pi-durable';
import type {
	DocumentAddressColumns,
	DurableReads,
} from '@werkerai/db';
import { BatchRefused } from './refusal.ts';

// Pi Durable's document helpers (storage/sqlite/storage.js).

/** Pi's JSON encoding of an indexed string: lossless whatever the string. */
export const encode_indexed = (value: string) =>
	JSON.stringify(value);

/** The scope columns of a document. */
export function scope_columns(
	scope: DocumentRecord['scope'],
): Pick<DocumentAddressColumns, 'scope_kind' | 'owner_id'> {
	switch (scope.kind) {
		case 'session':
			return { scope_kind: 'session', owner_id: 0 };
		case 'conversation':
			return {
				scope_kind: 'conversation',
				owner_id: scope.conversationId,
			};
		case 'task':
			return { scope_kind: 'task', owner_id: scope.taskId };
	}
}

/** The indexed columns of a document's logical address. */
export function address_columns(
	address: DocumentAddress,
): DocumentAddressColumns {
	return {
		kind: encode_indexed(address.kind),
		...scope_columns(address.scope),
		family: address.key === undefined ? 0 : 1,
		key_value: encode_indexed(address.key ?? ''),
	};
}

/** One key per logical address, to count live incarnations. */
export function address_key(address: DocumentAddress) {
	const parts = address_columns(address);

	return JSON.stringify([
		parts.kind,
		parts.scope_kind,
		parts.owner_id,
		parts.family,
		parts.key_value,
	]);
}

export function is_alive_at(
	record: DocumentRecord,
	at: DocumentPoint,
) {
	if (at === 'current') return record.retiredAt === undefined;

	return (
		record.createdAt <= at &&
		(record.retiredAt === undefined || at < record.retiredAt)
	);
}

/** A document that keeps only its current content. */
export const is_current_only = (record: DocumentRecord) =>
	record.scope.kind !== 'conversation' || record.history === 'latest';

/**
 * A document's content at `at`: its newest base at or before it, with
 * the deltas after that base applied.
 */
export async function materialize_document(
	reads: DurableReads,
	id: number,
	at: DocumentPoint,
): Promise<StoredDocument | undefined> {
	const record = await reads.record<DocumentRecord>('documents', id);

	if (record === undefined) return undefined;

	if (at !== 'current' && is_current_only(record))
		throw new StorageRequestError(
			`Document ${id} does not retain historical content`,
		);

	if (!is_alive_at(record, at)) return undefined;

	const revisions = await reads.revisions(
		id,
		at === 'current' ? Number.MAX_SAFE_INTEGER : at,
	);

	if (!revisions)
		throw new BatchRefused(
			`Document ${id} is missing a required base`,
		);

	const { base, tail } = revisions;
	// SAFETY: a base revision holds a document's value, which Pi
	// defines as a JSON object (commit.ts writes `content.value`).
	let value = base.content as JsonObject;

	for (const revision of tail) {
		if (
			revision.kind !== 'delta' ||
			revision.version !== base.version
		)
			throw new BatchRefused(
				`Document ${id} crosses a stored version boundary without a base`,
			);

		// SAFETY: a delta revision holds Pi's ops (`content.ops`), and
		// applying ops to an object gives the next object, as in Pi's
		// SqliteStorage.
		value = apply(value, revision.content as Op[]) as JsonObject;
	}

	return {
		record,
		version: base.version,
		value,
		deltasSinceBase: tail.length,
	};
}

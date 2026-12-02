import {
	StorageRequestError,
	type DocumentContent,
	type DocumentCopySource,
	type DocumentCreate,
	type DocumentId,
	type DocumentRecord,
	type StorageWrite,
} from '@earendil-works/pi-durable';
import type { DurableReads, DurableWrites } from '@werkerai/db';
import {
	address_columns,
	address_key,
	is_current_only,
	materialize_document,
} from './documents.ts';
import { stored_seq } from './ids.ts';
import { BatchRefused } from './refusal.ts';

// Pi Durable's document actions of one batch (storage/sqlite/storage.js):
// what each document in the batch is created, copied, changed or
// retired with, checked before the batch writes anything.

type DocumentAction = {
	create?: DocumentCreate;
	content?: DocumentContent;
	copy?: DocumentCopySource;
	retire: boolean;
};

export type DocumentActions = Map<DocumentId, DocumentAction>;

const more_than_one = (id: number) =>
	new BatchRefused(
		`Document ${id} has more than one content command`,
	);

/** The document a write acts on; undefined for a table write. */
function document_id(write: StorageWrite): DocumentId | undefined {
	switch (write.type) {
		case 'document.create':
		case 'document.copy':
			return write.record.id;
		case 'document.change':
		case 'document.retire':
			return write.id;
		default:
			return undefined;
	}
}

/**
 * The record of a created document, alive from `seq`, and retired at it
 * too when the batch retires it.
 */
function created_record(
	create: DocumentCreate,
	seq: number,
	retire: boolean,
): DocumentRecord {
	const lifetime = retire
		? { createdAt: stored_seq(seq), retiredAt: stored_seq(seq) }
		: { createdAt: stored_seq(seq) };

	// SAFETY: DocumentCreate is DocumentRecord without its lifetime;
	// spreading the union loses which scope it is, not any field.
	return { ...create, ...lifetime } as DocumentRecord;
}

/** Each document's actions in a batch; refuses two content commands for one. */
export function prepare_document_actions(
	writes: readonly StorageWrite[],
): DocumentActions {
	const actions: DocumentActions = new Map();

	for (const write of writes) {
		const id = document_id(write);

		if (id === undefined) continue;

		let action = actions.get(id);

		if (action === undefined) {
			action = { retire: false };
			actions.set(id, action);
		}

		switch (write.type) {
			case 'document.create':
			case 'document.copy':
				if (action.create || action.content || action.copy)
					throw more_than_one(id);
				action.create = write.record;

				if (write.type === 'document.create')
					action.content = write.content;
				else action.copy = write.source;
				break;
			case 'document.change':
				if (action.content || action.copy) throw more_than_one(id);
				action.content = write.content;
				break;
			case 'document.retire':
				if (action.retire)
					throw new BatchRefused(
						`Document ${id} is retired more than once`,
					);
				action.retire = true;
				break;
		}
	}

	return actions;
}

/**
 * Checks the actions against the stored documents: each exists or is
 * created, none is retired, a delta follows its version, and no address
 * ends with two live incarnations.
 */
export async function check_document_actions(
	reads: DurableReads,
	actions: DocumentActions,
) {
	const live_counts = new Map<string, number>();

	for (const [id, action] of actions) {
		if (action.copy !== undefined && actions.has(action.copy.id))
			throw new BatchRefused(
				`Document copy ${id} source is changed in the copy batch`,
			);

		const existing = await reads.record<DocumentRecord>(
			'documents',
			id,
		);

		if (action.create === undefined && existing === undefined)
			throw new BatchRefused(`Unknown document: ${id}`);

		if (action.create !== undefined && existing !== undefined)
			throw new BatchRefused(`Document ${id} already exists`);

		if (existing?.retiredAt !== undefined)
			throw new BatchRefused(`Document ${id} is retired`);

		if (action.content?.kind === 'delta') {
			const previous = await reads.latest_revision_version(id);

			if (previous === undefined)
				throw new BatchRefused(`Document ${id} delta has no base`);

			if (previous !== action.content.version)
				throw new BatchRefused(
					`Document ${id} version transition requires a base`,
				);
		}

		const record = (action.create ?? existing)!;
		const key = address_key(record);

		let live =
			live_counts.get(key) ??
			((await reads.current_document_id(address_columns(record))) ===
			undefined
				? 0
				: 1);

		if (action.retire && existing !== undefined) live--;

		if (action.create !== undefined && !action.retire) live++;
		live_counts.set(key, live);
	}

	for (const live of live_counts.values())
		if (live > 1)
			throw new BatchRefused(
				'Document address already has a current incarnation',
			);
}

/** Resolves each copy to a base of its source's state before this batch. */
export async function resolve_copies(
	reads: DurableReads,
	actions: DocumentActions,
) {
	for (const [id, action] of actions) {
		if (action.copy === undefined) continue;

		try {
			const stored = await materialize_document(
				reads,
				action.copy.id,
				action.copy.at,
			);

			if (stored === undefined)
				throw new BatchRefused(
					`Fork source document ${action.copy.id} cannot be read`,
				);

			const create = action.create!;

			if (
				stored.record.scope.kind !== 'conversation' ||
				create.scope.kind !== 'conversation' ||
				stored.record.kind !== create.kind ||
				stored.record.key !== create.key ||
				stored.record.history !== create.history ||
				stored.record.fork !== create.fork
			)
				throw new BatchRefused(
					`Fork source document ${action.copy.id} does not match the copied record`,
				);

			action.content = {
				kind: 'base',
				version: stored.version,
				value: stored.value,
			};
		} catch (error) {
			// Pi's own refusals; a database failure stands as it is.
			if (
				!(error instanceof BatchRefused) &&
				!(error instanceof StorageRequestError)
			)
				throw error;

			throw new BatchRefused(`Document copy ${id} was rejected`, {
				cause: error,
			});
		}
	}
}

/** Writes each document's record and content at commit `seq`. */
export async function apply_document_actions(
	writes: DurableWrites,
	actions: DocumentActions,
	seq: number,
) {
	for (const [id, action] of actions) {
		const content = action.content;
		let record: DocumentRecord;

		if (action.create !== undefined) {
			record = created_record(action.create, seq, action.retire);

			await writes.claim_id(id, 'document');
			await writes.insert_document({
				id,
				...address_columns(record),
				created_at: seq,
				retired_at: action.retire ? seq : null,
				record: JSON.stringify(record),
			});
		} else {
			const stored = await writes.record<DocumentRecord>(
				'documents',
				id,
			);

			// Checked in `check_document_actions`, in this transaction.
			if (stored === undefined)
				throw new BatchRefused(`Unknown document: ${id}`);
			record = stored;
		}

		if (content !== undefined) {
			if (content.kind === 'base' && is_current_only(record))
				await writes.delete_revisions(id);

			await writes.insert_revision({
				document_id: id,
				seq,
				kind: content.kind,
				version: content.version,
				content: JSON.stringify(
					content.kind === 'base' ? content.value : content.ops,
				),
			});
		}

		if (action.retire) {
			if (action.create === undefined) {
				record = { ...record, retiredAt: stored_seq(seq) };
				await writes.retire_document(id, seq, JSON.stringify(record));
			}

			if (is_current_only(record)) await writes.delete_revisions(id);
		}
	}
}

import type { Seq, StorageWrite } from '@earendil-works/pi-durable';
import type {
	DurableReads,
	DurableRecordType,
	DurableWrites,
} from '@werkerai/db';
import {
	apply_document_actions,
	check_document_actions,
	prepare_document_actions,
	resolve_copies,
	type DocumentActions,
} from './document-actions.ts';
import { encode_indexed } from './documents.ts';
import { stored_seq } from './ids.ts';
import { BatchRefused } from './refusal.ts';

// Pi Durable's commit (storage/sqlite/storage.js), in one transaction
// that holds the run's claim.

/** What a commit stored: a seq per batch, and the refusal that stopped it. */
export type Committed = {
	seqs: Seq[];
	refused?: { error: unknown };
	/** The lowest id not yet used, for ids minted after it. */
	next_id: number;
};

/** The record type a write stores, under its own id. */
function record_type(write: StorageWrite): DurableRecordType {
	switch (write.type) {
		case 'conversation':
		case 'entry':
		case 'task':
		case 'submission':
			return write.type;
		default:
			return 'document';
	}
}

/** The id a write stores a record under, when it has one of its own. */
function write_id(write: StorageWrite) {
	switch (write.type) {
		case 'conversation':
		case 'entry':
		case 'task':
		case 'submission':
			return write.value.id;
		case 'document.create':
		case 'document.copy':
			return write.record.id;
		default:
			return undefined;
	}
}

/**
 * Refuses an id already used by another record type, a conversation,
 * entry or document id used twice, or one written twice in the batch.
 */
async function check_ids(
	reads: DurableReads,
	writes: readonly StorageWrite[],
) {
	const claimed = new Map<number, DurableRecordType>();

	for (const write of writes) {
		const id = write_id(write);

		if (id === undefined) continue;

		const table = record_type(write);

		const existing = await reads.record_type(id);
		const earlier = claimed.get(id);

		if (
			table === 'conversation' ||
			table === 'entry' ||
			table === 'document'
		) {
			if (existing !== undefined)
				throw new BatchRefused(
					`ID ${id} already belongs to ${existing}`,
				);

			if (earlier !== undefined)
				throw new BatchRefused(`ID ${id} is written more than once`);
		} else {
			if (existing !== undefined && existing !== table)
				throw new BatchRefused(
					`ID ${id} already belongs to ${existing}`,
				);

			if (earlier !== undefined && earlier !== table)
				throw new BatchRefused(
					`ID ${id} is written as two record types`,
				);
		}

		claimed.set(id, table);
	}
}

/** Writes one conversation, entry, task or submission at commit `seq`. */
async function apply_table_write(
	writes: DurableWrites,
	write: StorageWrite,
	seq: number,
) {
	switch (write.type) {
		case 'conversation': {
			const { value } = write;

			await writes.claim_id(value.id, 'conversation');

			return writes.insert_conversation({
				id: value.id,
				owner_conversation_id: value.owner?.conversationId ?? null,
				owner_task_id: value.owner?.taskId ?? null,
				record: JSON.stringify(value),
			});
		}

		case 'entry': {
			const { value } = write;

			await writes.claim_id(value.id, 'entry');

			return writes.insert_entry({
				id: value.id,
				conversation_id: value.conversationId,
				head: value.head ?? null,
				commit_seq: seq,
				record: JSON.stringify(value),
			});
		}

		case 'task': {
			const { value } = write;

			await writes.claim_id(value.id, 'task');

			return writes.upsert_task({
				id: value.id,
				conversation_id: value.conversationId,
				kind: encode_indexed(value.kind),
				status: value.state.status,
				abort_requested: value.abortRequested,
				background: value.background,
				record: JSON.stringify(value),
			});
		}

		case 'submission': {
			const { value } = write;

			await writes.claim_id(value.id, 'submission');

			return writes.upsert_submission({
				id: value.id,
				conversation_id: value.conversationId,
				request_id:
					value.requestId === undefined
						? null
						: encode_indexed(value.requestId),
				status: value.status,
				record: JSON.stringify(value),
			});
		}
	}
}

/**
 * Commits `batches` in order, each with its own seq, each checked
 * against the state the earlier ones left. The first batch the checks
 * refuse ends it; the ones before it are committed.
 */
export async function commit_batches(
	writes: DurableWrites,
	batches: readonly (readonly StorageWrite[])[],
	next_id: number,
): Promise<Committed> {
	const metadata = (await writes.metadata()) ?? {
		next_id: 2,
		next_seq: 1,
	};

	const seqs: Seq[] = [];
	let refused: Committed['refused'];
	let candidate = next_id;
	let next = metadata.next_seq;

	for (const batch of batches) {
		let actions: DocumentActions;

		// Only Pi's own checks refuse a batch; a database failure rejects
		// the whole call and rolls back the batches before it.
		try {
			actions = prepare_document_actions(batch);
			await check_ids(writes, batch);
			await check_document_actions(writes, actions);
			await resolve_copies(writes, actions);
		} catch (error) {
			if (!(error instanceof BatchRefused)) throw error;
			refused = { error };
			break;
		}

		const seq = next++;

		for (const write of batch)
			await apply_table_write(writes, write, seq);
		await apply_document_actions(writes, actions, seq);
		seqs.push(stored_seq(seq));

		for (const write of batch) {
			const id = write_id(write);

			if (id !== undefined) candidate = Math.max(candidate, id + 1);
		}
	}

	const stored_next_id = Math.max(metadata.next_id, candidate);

	if (seqs.length > 0)
		await writes.write_metadata(stored_next_id, next);

	return { seqs, refused, next_id: stored_next_id };
}

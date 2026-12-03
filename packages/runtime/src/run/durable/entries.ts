import type { Cursor } from '@earendil-works/pi-durable';
import {
	StorageRequestError,
	type ConversationId,
	type ConversationRecord,
	type EntryId,
	type EntryQuery,
	type EntryRecord,
	type Storage,
} from '@earendil-works/pi-durable';
import type { DurableReads } from '@werkerai/db';
import { stored_seq } from './ids.ts';
import { page, scan_start } from './scan.ts';

// Pi Durable's entry reads (storage/sqlite/storage.js): a conversation
// sees its own entries and its parents' up to where it forked.

const conversation_of = (reads: DurableReads, id: number) =>
	reads.record<ConversationRecord>('conversations', id);

async function known_conversation(reads: DurableReads, id: number) {
	const conversation = await conversation_of(reads, id);

	if (conversation === undefined)
		throw new StorageRequestError(`Unknown conversation: ${id}`);

	return conversation;
}

/** `upper`, lowered to a fork point `at`. */
const fork_cap = (upper: number | undefined, at: number) =>
	upper === undefined ? at : Math.min(upper, at);

/**
 * One entry and the commit that stored it; with a conversation, only
 * when the entry is visible through that conversation's ancestry.
 */
export async function read_entry(
	reads: DurableReads,
	id: EntryId,
	conversation_id?: ConversationId,
): ReturnType<Storage['entry']> {
	let conversation =
		conversation_id === undefined
			? undefined
			: await known_conversation(reads, conversation_id);

	const row = await reads.entry<EntryRecord>(id);

	if (row === undefined) return undefined;

	const entry = row.record;

	if (conversation !== undefined) {
		let upper = Number.POSITIVE_INFINITY;

		while (conversation.id !== entry.conversationId) {
			if (conversation.parent === undefined) return undefined;
			upper = Math.min(upper, conversation.parent.at);
			conversation = (await conversation_of(
				reads,
				conversation.parent.conversationId,
			))!;
		}

		if (entry.id > upper) return undefined;
	}

	return { entry, commitSeq: stored_seq(row.commit_seq) };
}

/** The newest visible entry with a head, at or before `at_or_before`. */
export async function latest_head_marker(
	reads: DurableReads,
	conversation_id: ConversationId,
	at_or_before: EntryId | undefined,
) {
	let conversation = await known_conversation(reads, conversation_id);
	let upper: number | undefined = at_or_before;

	while (true) {
		const record = await reads.latest_head<
			EntryRecord & { readonly head: EntryId }
		>(conversation.id, upper);

		if (record !== undefined) return record;

		if (conversation.parent === undefined) return undefined;
		upper = fork_cap(upper, conversation.parent.at);
		conversation = (await conversation_of(
			reads,
			conversation.parent.conversationId,
		))!;
	}
}

/** The visible entries of a range, newest first unless asked otherwise. */
export async function scan_entries(
	reads: DurableReads,
	query: EntryQuery,
	limit: number,
	cursor: Cursor | undefined,
) {
	const { order, after } = scan_start(
		query.order,
		cursor,
		'descending',
	);

	if (order === 'ascending')
		return scan_entries_ascending(reads, query, limit, after);

	let conversation = await known_conversation(
		reads,
		query.conversationId,
	);

	let upper: number | undefined = query.maxEntryId;

	if (after !== undefined)
		upper = Math.min(upper ?? Number.MAX_SAFE_INTEGER, after - 1);

	const values: EntryRecord[] = [];

	while (true) {
		const rows = await reads.entries<EntryRecord>(
			conversation.id,
			{ min: query.minEntryId, max: upper },
			'descending',
			limit + 1 - values.length,
		);

		values.push(...rows);

		if (values.length > limit || conversation.parent === undefined)
			break;

		upper = fork_cap(upper, conversation.parent.at);

		if (query.minEntryId !== undefined && upper < query.minEntryId)
			break;

		conversation = (await conversation_of(
			reads,
			conversation.parent.conversationId,
		))!;
	}

	return page(values, limit, 'descending');
}

/** Oldest first: the fork chain's segments from the root forward. */
async function scan_entries_ascending(
	reads: DurableReads,
	query: EntryQuery,
	limit: number,
	after: number | undefined,
) {
	const segments: { conversation_id: number; upper?: number }[] = [];

	let conversation = await known_conversation(
		reads,
		query.conversationId,
	);

	let upper: number | undefined = query.maxEntryId;

	while (true) {
		segments.push({ conversation_id: conversation.id, upper });

		if (conversation.parent === undefined) break;
		upper = fork_cap(upper, conversation.parent.at);

		if (query.minEntryId !== undefined && upper < query.minEntryId)
			break;

		conversation = (await conversation_of(
			reads,
			conversation.parent.conversationId,
		))!;
	}

	let lower: number | undefined = query.minEntryId;

	if (after !== undefined)
		lower = Math.max(lower ?? after + 1, after + 1);

	const values: EntryRecord[] = [];

	for (const segment of segments.reverse()) {
		const rows = await reads.entries<EntryRecord>(
			segment.conversation_id,
			{ min: lower, max: segment.upper },
			'ascending',
			limit + 1 - values.length,
		);

		values.push(...rows);

		if (values.length > limit) break;
	}

	return page(values, limit, 'ascending');
}

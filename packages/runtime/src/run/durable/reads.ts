import type { Context } from '@earendil-works/chord/context';
import type { JsonValue } from '@earendil-works/chord/json';
import type {
	ConversationId,
	ConversationRecord,
	Cursor,
	DocumentRecord,
	EntryId,
	ScanOrder,
	Storage,
	SubmissionRecord,
	TaskRecord,
} from '@earendil-works/pi-durable';
import type { DurableReads, DurableScanFilters } from '@werkerai/db';
import {
	address_columns,
	encode_indexed,
	materialize_document,
	scope_columns,
} from './documents.ts';
import {
	latest_head_marker,
	read_entry,
	scan_entries,
} from './entries.ts';
import { cursor_id, page, scan_start } from './scan.ts';

/** One read transaction on a run's durable state. */
export type Read = <T>(
	context: Context,
	fn: (reads: DurableReads) => Promise<T>,
) => Promise<T>;

type StoredTask = TaskRecord<JsonValue, JsonValue, JsonValue>;

/** A page of one of Pi's tables by id, from `cursor`, in `order`. */
function scan_table<R, T extends keyof DurableScanFilters>(
	read: Read,
	context: Context,
	scan: {
		table: T;
		filters: DurableScanFilters[T];
		order: ScanOrder | undefined;
		limit: number;
		cursor: Cursor | undefined;
	},
) {
	return read(context, async (reads) => {
		const start = scan_start(scan.order, scan.cursor, 'ascending');

		const rows = await reads.scan<R & { id: number }, T>(
			scan.table,
			scan.filters,
			start.order,
			start.after,
			scan.limit + 1,
		);

		return page(rows, scan.limit, start.order);
	});
}

/** Pi's lookups of one conversation, task or submission. */
function record_reads(read: Read) {
	return {
		conversation: (id, context) =>
			read(context, (reads) =>
				reads.record<ConversationRecord>('conversations', id),
			),
		task: (id, context) =>
			read(context, (reads) => reads.record<StoredTask>('tasks', id)),
		submission: (id, context) =>
			read(context, (reads) =>
				reads.record<SubmissionRecord>('submissions', id),
			),
		submissionByRequest: (conversation_id, request_id, context) =>
			read(context, (reads) =>
				reads.submission_by_request<SubmissionRecord>(
					conversation_id,
					encode_indexed(request_id),
				),
			),
	} satisfies Partial<Storage>;
}

/** Pi's scans of conversations, tasks and submissions. */
function table_scans(read: Read) {
	return {
		scanConversations: (query, limit, cursor, context) =>
			scan_table<ConversationRecord, 'conversations'>(read, context, {
				table: 'conversations',
				filters: {
					owner_conversation_id: query.ownerConversationId,
					owner_task_id: query.ownerTaskId,
				},
				order: query.order,
				limit,
				cursor,
			}),
		scanTasks: (query, limit, cursor, context) =>
			scan_table<StoredTask, 'tasks'>(read, context, {
				table: 'tasks',
				filters: {
					conversation_id: query.conversationId,
					kind:
						query.kind === undefined
							? undefined
							: encode_indexed(query.kind),
					status: query.status,
					abort_requested: query.abortRequested,
					background: query.background,
				},
				order: query.order,
				limit,
				cursor,
			}),
		scanSubmissions: (query, limit, cursor, context) =>
			scan_table<SubmissionRecord, 'submissions'>(read, context, {
				table: 'submissions',
				filters: {
					conversation_id: query.conversationId,
					status: query.status,
				},
				order: query.order,
				limit,
				cursor,
			}),
	} satisfies Partial<Storage>;
}

/** Pi's reads of entries, through a conversation's ancestry. */
function entry_reads(read: Read) {
	return {
		// SAFETY: one implementation of both overloads of `entry`. Pi
		// calls `entry(id, context)` or `entry(conversation, id, context)`;
		// only the second has a third argument.
		entry: ((
			first: number,
			second: number | Context,
			third?: Context,
		) =>
			third === undefined
				? read(second as Context, (reads) =>
						read_entry(reads, first as EntryId),
					)
				: read(third, (reads) =>
						read_entry(
							reads,
							second as EntryId,
							first as ConversationId,
						),
					)) as Storage['entry'],
		findLatestHeadMarker: (conversation_id, at_or_before, context) =>
			read(context, (reads) =>
				latest_head_marker(reads, conversation_id, at_or_before),
			),
		scanEntries: (query, limit, cursor, context) =>
			read(context, (reads) =>
				scan_entries(reads, query, limit, cursor),
			),
	} satisfies Partial<Storage>;
}

/** Pi's reads of documents. */
function document_reads(read: Read) {
	return {
		findDocument: (address, at, context) =>
			read(context, (reads) =>
				reads.find_document<DocumentRecord>(
					address_columns(address),
					at,
				),
			),
		// The record and its revisions are read in one transaction.
		document: (id, at, context) =>
			read(context, (reads) => materialize_document(reads, id, at)),
		scanDocuments: (query, limit, cursor, context) =>
			read(context, async (reads) => {
				const rows = await reads.scan_documents<DocumentRecord>(
					scope_columns(query.scope),
					query.kind === undefined
						? undefined
						: encode_indexed(query.kind),
					query.at,
					cursor_id(cursor),
					limit + 1,
				);

				return page(rows, limit);
			}),
	} satisfies Partial<Storage>;
}

/** Every read of Pi's Storage, each one read transaction. */
export function storage_reads(
	read: Read,
): Omit<Storage, 'commit' | 'mintId' | 'close'> {
	return {
		...record_reads(read),
		...table_scans(read),
		...entry_reads(read),
		...document_reads(read),
	};
}

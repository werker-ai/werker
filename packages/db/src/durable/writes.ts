import type { Queryable } from '../client/client.ts';
import {
	DurableReads,
	type DocumentAddressColumns,
} from './reads.ts';

/** Pi's record types, which share one id namespace in a run. */
export type DurableRecordType =
	| 'conversation'
	| 'entry'
	| 'task'
	| 'submission'
	| 'document';

/**
 * The reads and writes of one run's durable state, in a transaction
 * that holds the run's claim. Records are passed as JSON text.
 */
export class DurableWrites extends DurableReads {
	private readonly workspace_id: string;

	constructor(
		client: Queryable,
		workspace_id: string,
		run_id: string,
	) {
		super(client, run_id);
		this.workspace_id = workspace_id;
	}

	private async run(sql: string, params: unknown[]) {
		await this.client.query(sql, [
			this.run_id,
			this.workspace_id,
			...params,
		]);
	}

	async write_metadata(next_id: number, next_seq: number) {
		await this.client.query(
			'UPDATE durable.runs SET next_id = $2, next_seq = $3 WHERE run_id = $1',
			[this.run_id, next_id, next_seq],
		);
	}

	async claim_id(id: number, record_type: DurableRecordType) {
		await this.run(
			`INSERT INTO durable.record_ids (run_id, workspace_id, id, record_type)
			 VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING`,
			[id, record_type],
		);
	}

	async insert_conversation(row: {
		id: number;
		owner_conversation_id: number | null;
		owner_task_id: number | null;
		record: string;
	}) {
		await this.run(
			`INSERT INTO durable.conversations
			   (run_id, workspace_id, id, owner_conversation_id, owner_task_id, record)
			 VALUES ($1, $2, $3, $4, $5, $6)`,
			[
				row.id,
				row.owner_conversation_id,
				row.owner_task_id,
				row.record,
			],
		);
	}

	async insert_entry(row: {
		id: number;
		conversation_id: number;
		head: number | null;
		commit_seq: number;
		record: string;
	}) {
		await this.run(
			`INSERT INTO durable.entries
			   (run_id, workspace_id, id, conversation_id, head, commit_seq, record)
			 VALUES ($1, $2, $3, $4, $5, $6, $7)`,
			[
				row.id,
				row.conversation_id,
				row.head,
				row.commit_seq,
				row.record,
			],
		);
	}

	async upsert_task(row: {
		id: number;
		conversation_id: number;
		kind: string;
		status: string;
		abort_requested: boolean;
		background: boolean;
		record: string;
	}) {
		await this.run(
			`INSERT INTO durable.tasks (run_id, workspace_id, id, conversation_id,
			   kind, status, abort_requested, background, record)
			 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
			 ON CONFLICT (run_id, id) DO UPDATE SET
			   conversation_id = excluded.conversation_id, kind = excluded.kind,
			   status = excluded.status, abort_requested = excluded.abort_requested,
			   background = excluded.background, record = excluded.record`,
			[
				row.id,
				row.conversation_id,
				row.kind,
				row.status,
				row.abort_requested,
				row.background,
				row.record,
			],
		);
	}

	async upsert_submission(row: {
		id: number;
		conversation_id: number;
		request_id: string | null;
		status: string;
		record: string;
	}) {
		await this.run(
			`INSERT INTO durable.submissions
			   (run_id, workspace_id, id, conversation_id, request_id, status, record)
			 VALUES ($1, $2, $3, $4, $5, $6, $7)
			 ON CONFLICT (run_id, id) DO UPDATE SET
			   conversation_id = excluded.conversation_id,
			   request_id = excluded.request_id, status = excluded.status,
			   record = excluded.record`,
			[
				row.id,
				row.conversation_id,
				row.request_id,
				row.status,
				row.record,
			],
		);
	}

	async insert_document(
		row: DocumentAddressColumns & {
			id: number;
			created_at: number;
			retired_at: number | null;
			record: string;
		},
	) {
		await this.run(
			`INSERT INTO durable.documents (run_id, workspace_id, id, kind, family,
			   key_value, scope_kind, owner_id, created_at, retired_at, record)
			 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
			[
				row.id,
				row.kind,
				row.family,
				row.key_value,
				row.scope_kind,
				row.owner_id,
				row.created_at,
				row.retired_at,
				row.record,
			],
		);
	}

	async retire_document(
		id: number,
		retired_at: number,
		record: string,
	) {
		await this.client.query(
			`UPDATE durable.documents SET retired_at = $3, record = $4
			 WHERE run_id = $1 AND id = $2`,
			[this.run_id, id, retired_at, record],
		);
	}

	async delete_revisions(document_id: number) {
		await this.client.query(
			'DELETE FROM durable.document_revisions WHERE run_id = $1 AND document_id = $2',
			[this.run_id, document_id],
		);
	}

	async insert_revision(row: {
		document_id: number;
		seq: number;
		kind: 'base' | 'delta';
		version: number;
		content: string;
	}) {
		await this.run(
			`INSERT INTO durable.document_revisions
			   (run_id, workspace_id, document_id, seq, kind, version, content)
			 VALUES ($1, $2, $3, $4, $5, $6, $7)`,
			[row.document_id, row.seq, row.kind, row.version, row.content],
		);
	}
}

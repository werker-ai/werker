import type { QueryResultRow } from 'pg';
import type { Queryable } from '../client/client.ts';

/** Id order of a scan: `ascending` is oldest first. */
export type DurableScanOrder = 'ascending' | 'descending';

/** A point in a run's commit sequence, or its current state. */
export type DurablePoint = number | 'current';

/** The indexed columns of a document's logical address. */
export type DocumentAddressColumns = {
	/** JSON-encoded, as Pi writes it. */
	kind: string;
	scope_kind: 'session' | 'conversation' | 'task';
	owner_id: number;
	family: 0 | 1;
	/** JSON-encoded, as Pi writes it. */
	key_value: string;
};

/** The tables scanned by id with optional column filters. */
export type DurableScanFilters = {
	conversations: {
		owner_conversation_id?: number;
		owner_task_id?: number;
	};
	tasks: {
		conversation_id?: number;
		kind?: string;
		status?: string;
		abort_requested?: boolean;
		background?: boolean;
	};
	submissions: { conversation_id?: number; status?: string };
};

/** One stored revision of a document's content. */
export type DurableRevision = {
	seq: number;
	kind: 'base' | 'delta';
	version: number;
	content: unknown;
};

/** A row of a record of the type the run's storage wrote to that table. */
type RecordRow<R> = { record: R };

const number_or_undefined = (value: string | null | undefined) =>
	value === null || value === undefined ? undefined : Number(value);

/** The id clause, its parameter and the `ORDER BY` direction of a scan. */
const scan_clause = (
	order: DurableScanOrder,
	after: number | undefined,
	param: number,
) =>
	order === 'ascending'
		? {
				clause: `id > $${param}`,
				value: after ?? -1,
				direction: 'ASC',
			}
		: {
				clause: `id < $${param}`,
				value: after ?? Number.MAX_SAFE_INTEGER,
				direction: 'DESC',
			};

const address_clause = `kind = $2 AND scope_kind = $3 AND owner_id = $4
	AND family = $5 AND key_value = $6`;

const address_params = (address: DocumentAddressColumns) => [
	address.kind,
	address.scope_kind,
	address.owner_id,
	address.family,
	address.key_value,
];

/**
 * The reads of one run's durable state, in the transaction of
 * `client`: Pi Durable's SQLite queries, each scoped to the run.
 * Records come back parsed.
 */
export class DurableReads {
	protected readonly client: Queryable;
	protected readonly run_id: string;

	constructor(client: Queryable, run_id: string) {
		this.client = client;
		this.run_id = run_id;
	}

	protected async one<T extends QueryResultRow>(
		sql: string,
		params: unknown[],
	): Promise<T | undefined> {
		return (await this.client.query<T>(sql, [this.run_id, ...params]))
			.rows[0];
	}

	protected async all<T extends QueryResultRow>(
		sql: string,
		params: unknown[],
	) {
		return (await this.client.query<T>(sql, [this.run_id, ...params]))
			.rows;
	}

	async metadata() {
		const row = await this.one<{ next_id: string; next_seq: string }>(
			'SELECT next_id, next_seq FROM durable.runs WHERE run_id = $1',
			[],
		);

		return row
			? {
					next_id: Number(row.next_id),
					next_seq: Number(row.next_seq),
				}
			: undefined;
	}

	async record_type(id: number) {
		return (
			await this.one<{ record_type: string }>(
				'SELECT record_type FROM durable.record_ids WHERE run_id = $1 AND id = $2',
				[id],
			)
		)?.record_type;
	}

	/**
	 * Records come back as the type the caller names: the one the run's
	 * storage wrote to that table.
	 */
	async record<R>(
		table: 'conversations' | 'tasks' | 'submissions' | 'documents',
		id: number,
	) {
		return (
			await this.one<RecordRow<R>>(
				`SELECT record FROM durable.${table} WHERE run_id = $1 AND id = $2`,
				[id],
			)
		)?.record;
	}

	async entry<R>(id: number) {
		const row = await this.one<RecordRow<R> & { commit_seq: string }>(
			'SELECT record, commit_seq FROM durable.entries WHERE run_id = $1 AND id = $2',
			[id],
		);

		return row
			? { record: row.record, commit_seq: Number(row.commit_seq) }
			: undefined;
	}

	/** The newest entry with a head in a conversation, at or below `upper`. */
	async latest_head<R>(conversation_id: number, upper?: number) {
		return (
			await this.one<RecordRow<R>>(
				`SELECT record FROM durable.entries
				 WHERE run_id = $1 AND conversation_id = $2 AND head IS NOT NULL
				   AND ($3::bigint IS NULL OR id <= $3)
				 ORDER BY id DESC LIMIT 1`,
				[conversation_id, upper ?? null],
			)
		)?.record;
	}

	/** A conversation's own entries between `min` and `max`, inclusive. */
	async entries<R>(
		conversation_id: number,
		range: { min?: number; max?: number },
		order: DurableScanOrder,
		limit: number,
	) {
		const rows = await this.all<RecordRow<R>>(
			`SELECT record FROM durable.entries
			 WHERE run_id = $1 AND conversation_id = $2
			   AND ($3::bigint IS NULL OR id >= $3)
			   AND ($4::bigint IS NULL OR id <= $4)
			 ORDER BY id ${order === 'ascending' ? 'ASC' : 'DESC'} LIMIT $5`,
			[conversation_id, range.min ?? null, range.max ?? null, limit],
		);

		return rows.map((row) => row.record);
	}

	/** Records by id after `after`, matching every filter given. */
	async scan<R, T extends keyof DurableScanFilters>(
		table: T,
		filters: DurableScanFilters[T],
		order: DurableScanOrder,
		after: number | undefined,
		limit: number,
	) {
		const scan = scan_clause(order, after, 2);
		const clauses = [scan.clause];
		const params: unknown[] = [scan.value];

		for (const [column, value] of Object.entries(filters)) {
			if (value === undefined) continue;
			params.push(value);
			// Column names come from `DurableScanFilters`, never from input.
			clauses.push(`${column} = $${params.length + 1}`);
		}

		params.push(limit);

		const rows = await this.all<RecordRow<R>>(
			`SELECT record FROM durable.${table}
			 WHERE run_id = $1 AND ${clauses.join(' AND ')}
			 ORDER BY id ${scan.direction} LIMIT $${params.length + 1}`,
			params,
		);

		return rows.map((row) => row.record);
	}

	async submission_by_request<R>(
		conversation_id: number,
		request_id: string,
	) {
		return (
			await this.one<RecordRow<R>>(
				`SELECT record FROM durable.submissions
				 WHERE run_id = $1 AND conversation_id = $2 AND request_id = $3`,
				[conversation_id, request_id],
			)
		)?.record;
	}

	/** The incarnation at an address alive at `at`, newest first. */
	async find_document<R>(
		address: DocumentAddressColumns,
		at: DurablePoint,
	) {
		const alive =
			at === 'current'
				? 'retired_at IS NULL'
				: 'created_at <= $7 AND (retired_at IS NULL OR retired_at > $7)';

		return (
			await this.one<RecordRow<R>>(
				`SELECT record FROM durable.documents
				 WHERE run_id = $1 AND ${address_clause} AND ${alive}
				 ORDER BY created_at DESC LIMIT 1`,
				[
					...address_params(address),
					...(at === 'current' ? [] : [at]),
				],
			)
		)?.record;
	}

	/** The id of the incarnation not retired at an address. */
	async current_document_id(address: DocumentAddressColumns) {
		return number_or_undefined(
			(
				await this.one<{ id: string }>(
					`SELECT id FROM durable.documents
					 WHERE run_id = $1 AND ${address_clause} AND retired_at IS NULL
					 LIMIT 1`,
					address_params(address),
				)
			)?.id,
		);
	}

	async scan_documents<R>(
		scope: Pick<DocumentAddressColumns, 'scope_kind' | 'owner_id'>,
		kind: string | undefined,
		at: DurablePoint,
		after: number | undefined,
		limit: number,
	) {
		const alive =
			at === 'current'
				? 'retired_at IS NULL'
				: 'created_at <= $6 AND (retired_at IS NULL OR retired_at > $6)';

		const rows = await this.all<RecordRow<R>>(
			`SELECT record FROM durable.documents
			 WHERE run_id = $1 AND scope_kind = $2 AND owner_id = $3 AND id > $4
			   AND ($5::text IS NULL OR kind = $5) AND ${alive}
			 ORDER BY id LIMIT ${at === 'current' ? '$6' : '$7'}`,
			[
				scope.scope_kind,
				scope.owner_id,
				after ?? -1,
				kind ?? null,
				...(at === 'current' ? [] : [at]),
				limit,
			],
		);

		return rows.map((row) => row.record);
	}

	/** The version of a document's latest revision. */
	async latest_revision_version(document_id: number) {
		return number_or_undefined(
			(
				await this.one<{ version: string }>(
					`SELECT version FROM durable.document_revisions
					 WHERE run_id = $1 AND document_id = $2
					 ORDER BY seq DESC LIMIT 1`,
					[document_id],
				)
			)?.version,
		);
	}

	/** A document's newest base at or below `upper`, then the revisions after it. */
	async revisions(document_id: number, upper: number) {
		const base = await this.one<RevisionRow>(
			`SELECT seq, kind, version, content FROM durable.document_revisions
			 WHERE run_id = $1 AND document_id = $2 AND kind = 'base' AND seq <= $3
			 ORDER BY seq DESC LIMIT 1`,
			[document_id, upper],
		);

		if (!base) return undefined;

		const tail = await this.all<RevisionRow>(
			`SELECT seq, kind, version, content FROM durable.document_revisions
			 WHERE run_id = $1 AND document_id = $2 AND seq > $3 AND seq <= $4
			 ORDER BY seq`,
			[document_id, base.seq, upper],
		);

		return { base: revision(base), tail: tail.map(revision) };
	}
}

type RevisionRow = {
	seq: string;
	kind: 'base' | 'delta';
	version: string;
	content: unknown;
};

const revision = (row: RevisionRow): DurableRevision => ({
	seq: Number(row.seq),
	kind: row.kind,
	version: Number(row.version),
	content: row.content,
});

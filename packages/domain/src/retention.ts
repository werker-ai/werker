/**
 * How long, in days, an instance keeps what grows with use; null keeps
 * it for ever. Run detail (traces and activity) counts from when the
 * run ended, ended project previews and discarded changes from when
 * they ended. Spend, totals, step results, factory conversations and
 * versions are always kept.
 */
export type RetentionSettings = {
	keep_run_detail_days: number | null;
	keep_audit_days: number | null;
	keep_ended_items_days: number | null;
};

/**
 * What a new instance keeps for: the column defaults of
 * `instance_settings` (a test ties them to the schema).
 */
export const retention_defaults = {
	keep_run_detail_days: 90,
	keep_audit_days: 365,
	keep_ended_items_days: 30,
} as const satisfies RetentionSettings;

/** What `delete_expired_records` deleted from one table. */
export type ExpiredRecordsCount = {
	table_name: string;
	deleted: number;
};

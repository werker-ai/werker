/** The longest a retention setting can be: ten years, in days. */
export const retention_days_limit = 3650;

/** The result of reading a retention field. */
export type RetentionDays =
	| { ok: true; days: number | null }
	| { ok: false; problem: string };

/**
 * Reads a retention field: empty keeps for ever (null days), else a
 * whole number of days from 1 to `retention_days_limit`.
 */
export function parse_retention_days(text: string): RetentionDays {
	const trimmed = text.trim();

	if (!trimmed) return { ok: true, days: null };
	const days = Number(trimmed);

	return /^\d+$/.test(trimmed) &&
		days >= 1 &&
		days <= retention_days_limit
		? { ok: true, days }
		: {
				ok: false,
				problem: `Use a whole number of days from 1 to ${retention_days_limit}, or leave it empty.`,
			};
}

/** Whether `days` can be saved: null (keep for ever) or in range. */
export function valid_retention_days(
	days: number | null,
): days is number | null {
	return (
		days === null ||
		(Number.isInteger(days) &&
			days >= 1 &&
			days <= retention_days_limit)
	);
}

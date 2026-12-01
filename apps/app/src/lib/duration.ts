/**
 * Milliseconds since the epoch for a timestamp as Postgres prints it
 * (`2026-11-10 12:00:00.5+00`), which not every browser's Date
 * parses, or as ISO 8601.
 */
export function parse_time(value: string) {
	return Date.parse(
		value.replace(' ', 'T').replace(/([+-]\d{2})$/, '$1:00'),
	);
}

/** A span of time, to the second: `8s`, `2m 05s`, `1h 03m`. */
export function format_duration(ms: number) {
	const seconds = Math.max(0, Math.floor(ms / 1000));
	const pad = (value: number) => String(value).padStart(2, '0');

	if (seconds < 60) return `${seconds}s`;
	const minutes = Math.floor(seconds / 60);

	if (minutes < 60) return `${minutes}m ${pad(seconds % 60)}s`;

	return `${Math.floor(minutes / 60)}h ${pad(minutes % 60)}m`;
}

/**
 * How long a run has taken: from when a worker first claimed it until
 * it ended, or until `now` while it is still going. Null before it
 * starts, and while it waits for input (it has no end to count to and
 * is not working).
 */
export function run_elapsed(
	run: {
		readonly status: string;
		readonly started_at: string | null;
		readonly finished_at: string | null;
	},
	now: number,
) {
	if (!run.started_at) return null;
	const started = parse_time(run.started_at);

	if (run.finished_at)
		return Math.max(0, parse_time(run.finished_at) - started);

	if (run.status !== 'running') return null;

	return Math.max(0, now - started);
}

/** The first wait before the LISTEN connection is opened again. */
export const first_reconnect_ms = 1_000;

/** The longest wait between attempts while Postgres stays down. */
export const longest_reconnect_ms = 30_000;

/**
 * How long to wait before reconnect attempt `failures` (0 for the
 * first): doubling from one second, at most thirty.
 */
export function reconnect_delay(failures: number) {
	return Math.min(
		first_reconnect_ms * 2 ** Math.max(0, failures),
		longest_reconnect_ms,
	);
}

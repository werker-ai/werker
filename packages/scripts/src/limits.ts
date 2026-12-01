/** What one script may use. */
export const script_limits = {
	/** Characters of code. */
	code: 50_000,
	/** How long it may take, its calls included. */
	timeout_ms: 30_000,
	/** How many functions it may call. */
	calls: 50,
	/** How much the script's own memory may grow to. */
	memory_bytes: 64 * 1024 * 1024,
	/** The process around it, beyond the script's memory. */
	heap_mb: 64,
	/** Characters in one message from the process. */
	message: 2 * 1024 * 1024,
	/** Characters of what the script gives back. */
	result: 60_000,
} as const;

/** How many scripts run at once. */
export const script_slots = { total: 4, each: 2 } as const;

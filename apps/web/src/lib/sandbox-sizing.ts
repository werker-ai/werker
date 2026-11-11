/** Memory kept back for the host itself and gVisor's own use. */
const host_reserve = 0.1;

/**
 * About how many sandboxes fit on a host: its memory, less a margin,
 * divided by the memory each sandbox may use. Null when either is
 * unknown (no per-sandbox limit means one sandbox could take it all).
 */
export function sandboxes_that_fit(
	host_memory_mb: number | null,
	sandbox_memory_mb: number,
) {
	if (!host_memory_mb || !(sandbox_memory_mb > 0)) return null;

	return Math.max(
		1,
		Math.floor(
			(host_memory_mb * (1 - host_reserve)) / sandbox_memory_mb,
		),
	);
}

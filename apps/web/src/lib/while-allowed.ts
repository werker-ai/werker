/** A stream was authorized at open. Recheck before sending once that answer expires. */
export function periodic_check(
	allowed: () => Promise<boolean>,
	{
		recheck_ms = 60_000,
		now = Date.now,
	}: { recheck_ms?: number; now?: () => number } = {},
) {
	let checked = now();

	return async () => {
		if (now() - checked < recheck_ms) return true;

		if (!(await allowed())) return false;
		checked = now();

		return true;
	};
}

/**
 * Passes a long-lived stream's values on while `allowed` still says
 * yes. It is asked again before a value is sent once `recheck_ms` has
 * passed since the last answer, so nothing is sent more than that long
 * after access is lost; the stream then ends.
 */
export async function* while_allowed<T>(
	source: AsyncIterable<T>,
	allowed: () => Promise<boolean>,
	options: { recheck_ms?: number; now?: () => number } = {},
): AsyncGenerator<T, void, void> {
	const permitted = periodic_check(allowed, options);

	for await (const value of source) {
		if (!(await permitted())) return;

		yield value;
	}
}

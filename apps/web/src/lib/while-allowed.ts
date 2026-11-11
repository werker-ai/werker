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
	const { recheck_ms = 60_000, now = Date.now } = options;
	// The caller checked access when the stream opened.
	let checked = now();

	for await (const value of source) {
		if (now() - checked >= recheck_ms) {
			if (!(await allowed())) return;
			checked = now();
		}

		yield value;
	}
}

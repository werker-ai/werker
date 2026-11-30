const hour_ms = 60 * 60_000;

/** No second email for the same request within this. */
const repeat_ms = 10 * 60_000;

/** Most emails an hour: the form is open to anyone. */
const most_an_hour = 100;

/**
 * The requests emailed in the last hour, in this process only: a
 * restart forgets. `ask` counts a request it answers `send`; `recent`
 * was just emailed; `full` has reached the hour's limit. `forget` a
 * request whose email was not sent, so it can be tried again.
 */
export function send_limit(now: () => number = Date.now) {
	const sent = new Map<string, number>();

	return {
		ask(request: string): 'send' | 'recent' | 'full' {
			for (const [other, at] of sent)
				if (now() - at >= hour_ms) sent.delete(other);

			const last = sent.get(request);

			if (last !== undefined && now() - last < repeat_ms)
				return 'recent';

			if (sent.size >= most_an_hour && last === undefined)
				return 'full';

			sent.set(request, now());

			return 'send';
		},
		forget(request: string) {
			sent.delete(request);
		},
	};
}

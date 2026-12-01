import * as v from 'valibot';

/**
 * Redaction and size limits for run traces, ported from my-pi's
 * pi-observability (`src/redact.ts` and the payload summary limits in
 * `src/index.ts` and `src/message-text.ts`). A trace keeps summaries,
 * never a whole request, and is stored in Postgres beside the
 * workspace's other records.
 */

export const redacted = '[REDACTED]';

/** A string in a summary. */
export const summary_text_limit = 500;

/** A prompt. */
export const prompt_limit = 4000;

/** A tool input's own values (a command, a path, code). */
export const input_limit = 2000;

/** An assistant's visible response, and a failure's output. */
export const response_limit = 16_000;

const secret_key =
	/(api[_-]?key|authorization|bearer|client[_-]?secret|cookie|password|secret|token)/i;

// Usage counters such as totalTokens, max_tokens, or tokenCount hold
// numbers, not credentials.
const token_count_key = /(tokens|token[_-]?count)$/i;

/** Whether a key's value is a credential and is not kept. */
export function is_secret_key(key: string): boolean {
	return secret_key.test(key) && !token_count_key.test(key);
}

const secret_values = [
	// JSON Web Tokens and other dotted tokens.
	/\b[A-Za-z0-9_-]{24,}\.[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{16,}\b/g,
	// Provider keys.
	/\b(?:sk|pk|ghp|ghs|github_pat|glpat|xox[baprs])-?[A-Za-z0-9_-]{20,}\b/g,
	// Werker: a credential after its label in a command or header,
	// such as `Authorization: Bearer x` or `?api_key=x`.
	/(?<=\b(?:authorization|bearer|api[_-]?key|password|secret|token)["']?\s*[:=]?\s*(?:bearer\s+|basic\s+)?)[A-Za-z0-9._~+/=-]{8,}/gi,
];

/** Text with credential-shaped values replaced. */
export function redact_text(value: string): string {
	let out = value;

	for (const pattern of secret_values)
		out = out.replace(pattern, redacted);

	return out;
}

/** Text cut to `limit` characters, marked with an ellipsis. */
export function summarize_text(value: string, limit: number): string {
	return value.length > limit ? `${value.slice(0, limit)}…` : value;
}

/** A JSON value, as a message's arguments and details are. */
export type Json =
	| null
	| boolean
	| number
	| string
	| readonly Json[]
	| { readonly [key: string]: Json };

const json_object = v.record(
	v.string(),
	v.custom<Json>(() => true),
);

/**
 * A value with credentials removed: values of secret keys replaced,
 * credential-shaped strings replaced, strings cut to `limit`.
 */
export function redact_value(
	value: Json,
	limit = summary_text_limit,
): Json {
	const string = v.safeParse(v.string(), value);

	if (string.success)
		return summarize_text(redact_text(string.output), limit);

	if (Array.isArray(value))
		return value.map((item: Json) => redact_value(item, limit));

	const object = v.safeParse(json_object, value);

	if (!object.success) return value;

	return Object.fromEntries(
		Object.entries(object.output).map(([key, item]) => [
			key,
			is_secret_key(key) ? redacted : redact_value(item, limit),
		]),
	);
}

/** A summary as text: a string as itself, anything else as JSON. */
export function summary_text(
	value: Json | undefined,
	limit = summary_text_limit,
): string | null {
	if (value === undefined || value === null) return null;

	const string = v.safeParse(v.string(), value);

	const text = string.success
		? summarize_text(redact_text(string.output), limit)
		: JSON.stringify(redact_value(value, limit));

	return text || null;
}

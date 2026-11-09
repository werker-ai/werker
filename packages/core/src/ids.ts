const uuid =
	/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Whether a value is a row ID. IDs from URLs and forms are checked
 * before they reach Postgres, so a malformed one reads as absent
 * instead of failing the query.
 */
export function is_id(value: string) {
	return uuid.test(value);
}

import { connection_copy } from '#lib/messaging.js';
import * as v from 'valibot';

export const connection_schema = v.object({
	adapter: v.pipe(
		v.string(),
		v.nonEmpty(connection_copy.provider_required),
		v.maxLength(64),
	),
	_key: v.pipe(
		v.string(),
		v.trim(),
		v.nonEmpty(connection_copy.key_required),
		v.maxLength(8192),
	),
});

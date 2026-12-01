import {
	check_connection,
	open_secret,
	secret_context,
} from '@werkerai/connections';
import {
	connection_check_channel,
	read_connection,
	save_connection_check,
	type Db,
} from '@werkerai/db';
import type { ConnectionCheck } from '@werkerai/domain';

const id_pattern =
	/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const message_of = (cause: unknown) =>
	cause instanceof Error ? cause.message : String(cause);

/**
 * Checks one connection with its stored credential and records the
 * result against the revision that was checked. Returns undefined for
 * a connection that no longer exists. Results carry only Werker's own
 * messages, never upstream text or the credential.
 */
export async function check_stored_connection(
	db: Db,
	master_key: Buffer,
	workspace_id: string,
	id: string,
): Promise<ConnectionCheck | undefined> {
	const connection = await read_connection(db, workspace_id, id);

	if (!connection) return undefined;
	let result: ConnectionCheck;

	try {
		// Decrypted only for this request; never stored or logged.
		const key =
			connection.secret_id && connection.sealed
				? open_secret(
						master_key,
						connection.sealed,
						secret_context(workspace_id, connection.secret_id),
					)
				: undefined;

		try {
			result = await check_connection({
				adapter: connection.adapter,
				base_url: connection.base_url,
				config: connection.config,
				key,
			});
		} catch {
			result = {
				ok: false,
				message:
					'Connection check failed. Check its settings and try again.',
			};
		}
	} catch {
		result = {
			ok: false,
			message:
				'The stored credential could not be opened. Replace it and try again.',
		};
	}

	await save_connection_check(
		db,
		workspace_id,
		id,
		connection.revision,
		result,
	);

	return result;
}

/**
 * Checks a connection whenever `connection_check` names it: the web
 * app asks, because it cannot open stored credentials itself. Several
 * workers may check the same connection; the last answer wins.
 */
export function start_connection_checks(db: Db, master_key: Buffer) {
	return db.listen(connection_check_channel, (payload) => {
		const [workspace_id, id] = (payload ?? '').split(':');

		if (
			!workspace_id ||
			!id ||
			!id_pattern.test(workspace_id) ||
			!id_pattern.test(id)
		)
			return;

		void check_stored_connection(db, master_key, workspace_id, id)
			.then((result) => {
				if (result)
					console.log(
						`connection check (${id.slice(0, 8)}): ${result.ok ? 'ok' : 'failed'}`,
					);
			})
			.catch((cause: unknown) =>
				console.error(
					`connection check failed (${id.slice(0, 8)}): ${message_of(cause)}`,
				),
			);
	});
}

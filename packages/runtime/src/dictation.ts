import {
	dictation_adapter,
	mint_dictation_grant,
	open_secret,
	secret_context,
} from '@werkerai/connections';
import {
	answer_dictation,
	dictation_requested_channel,
	get_dictation_model,
	list_model_check_connections,
	type Db,
} from '@werkerai/db';
import type { DictationAnswer } from '@werkerai/domain';

const id_pattern =
	/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const message_of = (cause: unknown) =>
	cause instanceof Error ? cause.message : String(cause);

/**
 * A dictation grant for a workspace, made with the key of its connection
 * for the workspace's dictation model. The answer carries only Werker's
 * own messages, never upstream text or the key.
 */
export async function grant_dictation(
	db: Db,
	master_key: Buffer,
	workspace_id: string,
	mint = mint_dictation_grant,
): Promise<DictationAnswer> {
	const model_id = await get_dictation_model(db, workspace_id);
	const adapter = model_id ? dictation_adapter(model_id) : undefined;

	if (!model_id || !adapter) {
		return { error: 'Dictation is not set up for this workspace.' };
	}

	const connection = (
		await list_model_check_connections(db, workspace_id)
	).find(
		(candidate) =>
			candidate.adapter === adapter &&
			candidate.secret_id &&
			candidate.sealed,
	);

	if (!connection?.secret_id || !connection.sealed) {
		return {
			error:
				'The dictation model’s connection has no key. Add one in Admin.',
		};
	}

	try {
		// Decrypted only for this request; never stored or logged.
		const key = open_secret(
			master_key,
			connection.sealed,
			secret_context(workspace_id, connection.secret_id),
		);

		return {
			grant: await mint(
				{ adapter, base_url: connection.base_url, key },
				model_id,
			),
		};
	} catch (cause) {
		console.error(
			`dictation grant failed (${connection.id.slice(0, 8)}): ${message_of(cause)}`,
		);

		return {
			error: 'The provider did not start dictation. Try again.',
		};
	}
}

/**
 * Answers each `dictation_requested`: the web app asks, because it
 * cannot open stored credentials itself. Several workers may answer
 * the same request; the web app takes the first.
 */
export function start_dictation_grants(db: Db, master_key: Buffer) {
	return db.listen(dictation_requested_channel, (payload) => {
		const [workspace_id, request_id] = (payload ?? '').split(':');

		if (
			!workspace_id ||
			!request_id ||
			!id_pattern.test(workspace_id) ||
			!id_pattern.test(request_id)
		)
			return;

		void grant_dictation(db, master_key, workspace_id)
			.catch((cause: unknown): DictationAnswer => ({
				error: `Dictation did not start: ${message_of(cause)}`,
			}))
			.then((answer) => answer_dictation(db, request_id, answer))
			.catch((cause: unknown) =>
				console.error(
					`dictation answer failed (${request_id.slice(0, 8)}): ${message_of(cause)}`,
				),
			);
	});
}

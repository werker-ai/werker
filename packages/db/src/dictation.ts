import type { DictationAnswer } from '@werkerai/domain';
import type { Db } from './client.ts';

/** Channel notified with `tenant_id:request_id` to ask for a grant. */
export const dictation_requested_channel = 'dictation_requested';

/** Channel notified with `request_id:answer` when a worker answered. */
export const dictation_answered_channel = 'dictation_answered';

/**
 * The live speech-to-text model the tenant dictates with, as
 * `adapter/model`; null while dictation is off.
 */
export function get_dictation_model(
	db: Db,
	tenant_id: string,
): Promise<string | null> {
	return db.with_tenant(tenant_id, async (client) => {
		const { rows } = await client.query<{
			dictation_model_id: string | null;
		}>('SELECT dictation_model_id FROM tenant_settings');

		return rows[0]?.dictation_model_id ?? null;
	});
}

/** Sets the tenant's dictation model; null turns dictation off. */
export function set_dictation_model(
	db: Db,
	tenant_id: string,
	model_id: string | null,
) {
	return db.with_tenant(tenant_id, async (client) => {
		await client.query(
			`INSERT INTO tenant_settings (tenant_id, dictation_model_id)
			 VALUES ($1, $2)
			 ON CONFLICT (tenant_id)
			 DO UPDATE SET dictation_model_id = EXCLUDED.dictation_model_id`,
			[tenant_id, model_id],
		);
	});
}

/**
 * Asks workers for a dictation grant. The web app cannot make one:
 * only a worker can open the connection's key.
 */
export async function request_dictation(
	db: Db,
	tenant_id: string,
	request_id: string,
) {
	await db.query('SELECT pg_notify($1, $2)', [
		dictation_requested_channel,
		`${tenant_id}:${request_id}`,
	]);
}

/**
 * A worker's answer to one request. It travels in the notification
 * and is never stored; the grant in it stops working after a minute.
 */
export async function answer_dictation(
	db: Db,
	request_id: string,
	answer: DictationAnswer,
) {
	await db.query('SELECT pg_notify($1, $2)', [
		dictation_answered_channel,
		`${request_id}:${JSON.stringify(answer)}`,
	]);
}

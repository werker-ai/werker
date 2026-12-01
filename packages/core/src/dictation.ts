import {
	dictation_adapter,
	dictation_models,
	parse_dictation_answer,
} from '@werkerai/connections';
import {
	get_dictation_model as db_get_dictation_model,
	set_dictation_model as db_set_dictation_model,
	dictation_answered_channel,
	list_connections,
	request_dictation,
	type Db,
} from '@werkerai/db';
import type {
	DictationAnswer,
	DictationGrant,
} from '@werkerai/domain';
import { randomUUID } from 'node:crypto';

/** How long the web app waits for a worker's answer. */
const answer_ms = 15_000;

/**
 * The live speech-to-text model the workspace dictates with, as
 * `adapter/model`. Null while dictation is off.
 */
export function get_dictation_model(db: Db, workspace_id: string) {
	return db_get_dictation_model(db, workspace_id);
}

/** The dictation models the workspace's connections can serve. */
export async function list_dictation_models(
	db: Db,
	workspace_id: string,
) {
	const connections = await list_connections(db, workspace_id);

	return dictation_models(
		connections.map((connection) => connection.adapter),
	);
}

/**
 * Sets the dictation model, or turns dictation off with null. Refused
 * unless one of the workspace's connections can serve the model.
 */
export async function set_dictation_model(
	db: Db,
	workspace_id: string,
	model_id: string | null,
) {
	const chosen = model_id?.trim() || null;

	if (chosen) {
		const offered = await list_dictation_models(db, workspace_id);

		if (!offered.some((model) => model.id === chosen)) {
			throw new TypeError(
				'None of this workspace’s connections offers that dictation model.',
			);
		}
	}

	await db_set_dictation_model(db, workspace_id, chosen);

	return chosen;
}

/**
 * Gets a browser what it needs to dictate once: asks a worker for a
 * short-lived credential and waits for it. Throws a TypeError, safe to
 * show, when dictation is off, no worker answers or the provider
 * refuses.
 */
export async function start_dictation(
	db: Db,
	workspace_id: string,
	options: { wait_ms?: number } = {},
): Promise<DictationGrant> {
	const model_id = await db_get_dictation_model(db, workspace_id);

	if (!model_id || !dictation_adapter(model_id)) {
		throw new TypeError(
			'Dictation is not set up for this workspace.',
		);
	}

	const request_id = randomUUID();

	let settle: (
		answer: DictationAnswer | undefined,
	) => void = () => {};

	const answered = new Promise<DictationAnswer | undefined>(
		(resolve) => {
			settle = resolve;
		},
	);

	// Listening before asking, so a fast answer is not missed.
	const unlisten = await db.listen(
		dictation_answered_channel,
		(payload) => {
			if (!payload?.startsWith(`${request_id}:`)) return;
			settle(
				parse_dictation_answer(payload.slice(request_id.length + 1)),
			);
		},
	);

	const timer = setTimeout(
		() => settle(undefined),
		options.wait_ms ?? answer_ms,
	);

	try {
		await request_dictation(db, workspace_id, request_id);
		const answer = await answered;

		if (!answer) {
			throw new TypeError(
				'Dictation did not start. Check that a worker is running and try again.',
			);
		}

		if ('error' in answer) throw new TypeError(answer.error);

		return answer.grant;
	} finally {
		clearTimeout(timer);
		unlisten();
	}
}

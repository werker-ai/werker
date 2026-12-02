import { auth, db } from '#lib/server/db.js';
import { failure_status } from '#lib/server/api/operations.js';
import { projects_dir } from '#lib/server/projects.js';
import {
	bearer_key,
	check_api_key,
	OperationError,
	type KeyHolder,
	type OperationScope,
} from '@werkerai/core';
import {
	api_client_header,
	api_version,
	api_version_header,
	request_clients,
	type ApiFailure,
	type RequestClient,
} from '@werkerai/domain';

/** What a request with a key runs in. */
export type KeyScope = OperationScope & {
	readonly caller: KeyHolder;
};

/** Names the API's version on a response: a client checks every one. */
function with_version(response: Response) {
	response.headers.set(api_version_header, String(api_version));

	return response;
}

/** An API response, never cached. */
export const api_json = <Body>(body: Body, status = 200) =>
	Response.json(body ?? null, {
		status,
		headers: { 'cache-control': 'no-store' },
	});

export const api_failure = (
	status: number,
	reason: string,
	message: string,
) =>
	api_json(
		{ error: { reason, message } } satisfies ApiFailure,
		status,
	);

/** How a request came; it is only what the client says. */
function client_of(request: Request): RequestClient {
	const named = request.headers.get(api_client_header);

	return (
		request_clients.find(
			(client) => client === named && client !== 'app',
		) ?? 'api'
	);
}

function refused_key() {
	const response = api_failure(
		401,
		'unauthorized',
		'The API key is missing, expired or revoked. Make one in Werker, in Settings.',
	);

	response.headers.set('www-authenticate', 'Bearer');

	return response;
}

/**
 * Answers a request that carries an API key. A session is not enough,
 * so another page in the browser cannot call the API as the person
 * signed in.
 */
export const with_api_key = async (
	request: Request,
	answer: (scope: KeyScope) => Promise<Response>,
	client = client_of(request),
) => with_version(await answered(request, answer, client));

async function answered(
	request: Request,
	answer: (scope: KeyScope) => Promise<Response>,
	client: RequestClient,
): Promise<Response> {
	const holder = await check_api_key(
		auth(),
		db,
		bearer_key(request.headers),
	);

	if (!holder) return refused_key();

	try {
		return await answer({
			db,
			projects_dir,
			caller: { ...holder, client },
		});
	} catch (failure) {
		if (failure instanceof OperationError)
			return api_failure(
				failure_status[failure.reason],
				failure.reason,
				failure.message,
			);

		// A use case's TypeError is the caller's mistake.
		if (failure instanceof TypeError)
			return api_failure(400, 'invalid', failure.message);
		throw failure;
	}
}

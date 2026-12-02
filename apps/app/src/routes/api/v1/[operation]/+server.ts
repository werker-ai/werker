import {
	api_failure,
	api_json,
	with_api_key,
} from '#lib/server/api/api.js';
import { find_operation } from '@werkerai/core';
import type { RequestHandler } from './$types';

/** Runs the operation the path names, with the body as its input. */
export const POST: RequestHandler = ({ request, params }) =>
	with_api_key(request, async (scope) => {
		const operation = find_operation(params.operation);

		if (!operation)
			return api_failure(
				404,
				'not_found',
				`There is no operation called ${params.operation}.`,
			);

		let input: unknown;

		try {
			const body = await request.text();

			input = body ? JSON.parse(body) : {};
		} catch {
			return api_failure(400, 'invalid', 'The body is not JSON.');
		}

		return api_json(await operation.call(scope, input));
	});

import { api_json, with_api_key } from '#lib/server/api/api.js';
import { operation_catalog } from '@werkerai/core';
import type { RequestHandler } from './$types';

/** Every operation, with its input as JSON Schema. */
export const GET: RequestHandler = ({ request }) =>
	with_api_key(request, async () => api_json(operation_catalog()));

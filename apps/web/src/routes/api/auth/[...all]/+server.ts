import { auth } from '#lib/server/db.js';
import { handle_auth_request } from '@werkerai/core';
import type { RequestHandler } from './$types';

// Better Auth's endpoints (sign-in, sessions, organizations).
export const GET: RequestHandler = ({ request }) =>
	handle_auth_request(auth(), request);

export const POST: RequestHandler = ({ request }) =>
	handle_auth_request(auth(), request);

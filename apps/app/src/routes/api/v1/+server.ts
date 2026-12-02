import { api_json, with_api_key } from '#lib/server/api/api.js';
import { api_version, type ApiIdentity } from '@werkerai/domain';
import type { RequestHandler } from './$types';

/** Who the key acts as, so a client can check it works. */
export const GET: RequestHandler = ({ request }) =>
	with_api_key(request, async ({ caller }) =>
		api_json({
			api_version,
			email: caller.email,
			workspace_name: caller.membership.workspace_name,
			role: caller.membership.role,
			can_write: caller.key.can_write,
			can_answer: caller.key.can_answer,
		} satisfies ApiIdentity),
	);

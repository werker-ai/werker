import { api_failure, with_api_key } from '#lib/server/api/api.js';
import { respond_mcp } from '#lib/server/mcp/server.js';
import type { RequestHandler } from './$types';

/** The MCP server: an API key on every request, and never a session. */
const answer: RequestHandler = ({ request }) =>
	with_api_key(
		request,
		async (scope) =>
			(await respond_mcp(request, scope)) ??
			api_failure(404, 'not_found', 'Not found.'),
		'mcp',
	);

export { answer as DELETE, answer as GET, answer as POST };

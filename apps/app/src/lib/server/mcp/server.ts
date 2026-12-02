import type { KeyScope } from '#lib/server/api/api.js';
import { ValibotJsonSchemaAdapter } from '@tmcp/adapter-valibot';
import { HttpTransport } from '@tmcp/transport-http';
import { api_version } from '@werkerai/domain';
import { script_limits } from '@werkerai/scripts';
import { McpServer } from 'tmcp';
import * as v from 'valibot';
import { instructions } from './instructions.ts';
import {
	describe_functions,
	run_assistant_script,
	type ScriptTool,
} from './scripts.ts';
import { no_sessions } from './sessions.ts';

const server = new McpServer(
	{
		name: 'werker',
		version: String(api_version),
		description:
			'Start and manage Werker agents, workflows and factories',
	},
	{
		adapter: new ValibotJsonSchemaAdapter(),
		capabilities: { tools: {} },
		instructions,
	},
).withContext<KeyScope>();

const code_schema = v.object({
	code: v.pipe(
		v.string(),
		v.minLength(1),
		v.maxLength(script_limits.code),
	),
});

/** The request's key; every request has one (routes/mcp). */
function scope_of() {
	const scope = server.ctx.custom;

	if (!scope) throw new Error('A request without a key.');

	return scope;
}

/** Whether the request's key can use the tool that writes. */
function may_write() {
	const key = server.ctx.custom?.caller.key;

	return !!key && (key.can_write || key.can_answer);
}

async function answer(tool: ScriptTool, code: string) {
	const { failed, text } = await run_assistant_script(
		scope_of(),
		tool,
		code,
		server.ctx.signal,
	);

	return {
		isError: failed,
		content: [{ type: 'text' as const, text }],
	};
}

server.tool(
	{
		name: 'docs',
		description:
			'The functions a script can call. Without a query, every function in a line; with one, the TypeScript of those that match. Use it before writing a script.',
		annotations: { readOnlyHint: true, openWorldHint: false },
		schema: v.object({ query: v.optional(v.string()) }),
	},
	({ query }) => ({
		content: [{ type: 'text', text: describe_functions(query) }],
	}),
);

server.tool(
	{
		name: 'read',
		description:
			'Run JavaScript that only reads, such as: const { rows } = await tools.runs_list({}); return rows.map((run) => run.status). It has no network, files or timers.',
		annotations: { readOnlyHint: true, openWorldHint: false },
		schema: code_schema,
	},
	({ code }) => answer('read', code),
);

server.tool(
	{
		name: 'write',
		description:
			'Run JavaScript that can also start, change and stop work, which can spend money. Show the person what it will start first. What it did before failing stays done.',
		annotations: {
			readOnlyHint: false,
			destructiveHint: true,
			openWorldHint: true,
		},
		schema: code_schema,
		enabled: may_write,
	},
	// `enabled` only leaves it out of the list. Operations check too.
	({ code }) =>
		may_write()
			? answer('write', code)
			: {
					isError: true,
					content: [
						{
							type: 'text',
							text: 'This API key only reads. Use one that can write.',
						},
					],
				},
);

const transport = new HttpTransport(server, {
	path: '/mcp',
	disableSse: true,
	// A browser's page has no business here, whatever key it found.
	allowedOrigins: [],
	sessionManager: no_sessions,
});

/** Answers an MCP request, for whoever its key belongs to. */
export const respond_mcp = (request: Request, scope: KeyScope) =>
	transport.respond(request, scope);

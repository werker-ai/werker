import {
	map,
	obj,
	opt,
	str,
	unknown,
} from '@earendil-works/pi-schema';
import type { JsonValue } from '@werkerai/domain';
import * as v from 'valibot';
import { define_tool } from '../../tools/define.ts';
import type { Lookups } from '../types.ts';

/** The most lookups one planning conversation may make. */
export const most_lookups = 4;

/** Longest result the generator is given back, in characters. */
const result_limit = 12_000;

const listing = v.object({
	tools: v.array(
		v.looseObject({
			name: v.string(),
			annotations: v.optional(
				v.looseObject({ readOnlyHint: v.optional(v.boolean()) }),
			),
		}),
	),
});

const text_of = (value: JsonValue) => {
	const text = JSON.stringify(value);

	return text.length > result_limit
		? `${text.slice(0, result_limit)}… (cut: ask for less)`
		: text;
};

/** A call to an MCP source: its tools, or one of them that only reads. */
async function mcp_lookup(
	lookups: Lookups,
	args: {
		connection_id: string;
		tool?: string | undefined;
		// oxlint-disable-next-line anti-slop/no-unsafe-dictionary-type -- Tool arguments are the MCP server's to define.
		arguments?: Record<string, unknown> | undefined;
	},
	signal: AbortSignal | undefined,
) {
	const listed = await lookups.mcp_tools(args.connection_id, signal);

	if (!args.tool) return listed;

	const parsed = v.safeParse(listing, listed);

	const tool = parsed.success
		? parsed.output.tools.find((item) => item.name === args.tool)
		: undefined;

	if (!tool)
		throw new Error(`This connection has no tool ${args.tool}.`);

	// Only a tool its server marks as reading: a lookup changes nothing.
	if (tool.annotations?.readOnlyHint !== true)
		throw new Error(
			`${args.tool} is not marked read-only by its server, so it cannot be used to look something up.`,
		);

	return lookups.mcp_call(
		args.connection_id,
		args.tool,
		args.arguments ?? {},
		signal,
	);
}

/**
 * The generator's tool for looking something up while it shapes the
 * work: a web search, a page, or a read-only MCP tool, through one of
 * the workspace's connected services. `lookups` is undefined in a run
 * with nothing to look up through, where the tool refuses.
 */
export function look_up_tool(lookups: Lookups | undefined) {
	// Counted for the run's process: a restart starts the count again.
	let made = 0;

	return define_tool({
		name: 'look_up',
		description:
			'Look one thing up through a connected service, when the description names something worth checking (a current version, what an API offers). about says what you are looking up, in a few words the person reads. For a search or page service give method, path and body exactly as listed for it. For an MCP connection, leave tool out to list its tools, or give tool and arguments to call one that only reads. Nothing is changed.',
		parameters: obj({
			about: str(),
			connection_id: str(),
			method: opt(str()),
			path: opt(str()),
			body: opt(unknown()),
			tool: opt(str()),
			arguments: opt(map(unknown())),
		}),
		// The model's own tool: its calls are shown to the person.
		callers: ['model'],
		execute: async (args, _api, context) => {
			const source = lookups?.sources.find(
				(item) => item.id === args.connection_id,
			);

			if (!lookups || !source)
				throw new Error(
					'Nothing can be looked up through this connection.',
				);

			if (made >= most_lookups)
				throw new Error(
					`At most ${most_lookups} lookups: carry on with what you have.`,
				);
			made++;

			if (source.adapter === 'mcp') {
				const found = await mcp_lookup(
					lookups,
					args,
					context.abortSignal,
				);

				return { output: [{ type: 'text', text: text_of(found) }] };
			}

			const method = args.method ?? '';
			const path = args.path ?? '';

			const problem = lookups.request_problem(
				source.id,
				method,
				path,
			);

			if (problem) throw new Error(problem);

			const found = await lookups.request(
				source.id,
				{ method, path, body: args.body },
				context.abortSignal,
			);

			return { output: [{ type: 'text', text: text_of(found) }] };
		},
	});
}

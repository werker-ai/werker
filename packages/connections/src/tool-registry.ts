import type { CapabilityRef, ToolDescriptor } from '@werkerai/domain';
import {
	unmet_capabilities,
	type CapabilityMismatch,
} from '@werkerai/rules';

export type ToolHandler = (args: unknown) => Promise<unknown>;

export type Tool = ToolDescriptor & {
	readonly run: ToolHandler;
};

export type ToolRegistry = {
	list(): ToolDescriptor[];
	get(name: string): Tool | undefined;
	call(name: string, args: unknown): Promise<unknown>;
	unmet(required: readonly CapabilityRef[]): CapabilityMismatch[];
};

/**
 * One place for everything a program can call: sandbox tools, MCP
 * tools and operator-bound capabilities alike.
 */
export function create_tool_registry(
	tools: readonly Tool[],
): ToolRegistry {
	const by_name = new Map<string, Tool>();

	for (const tool of tools) {
		if (by_name.has(tool.name)) {
			throw new Error(`Duplicate tool: ${tool.name}`);
		}

		by_name.set(tool.name, tool);
	}

	const list = () =>
		[...by_name.values()].map(({ name, version, description }) => ({
			name,
			version,
			description,
		}));

	return {
		list,
		get: (name) => by_name.get(name),
		async call(name, args) {
			const tool = by_name.get(name);

			if (!tool) throw new Error(`Unknown tool: ${name}`);

			return tool.run(args);
		},
		unmet: (required) => unmet_capabilities(required, list()),
	};
}

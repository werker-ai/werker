import ts from 'typescript';
import { line_of, script_regions } from './source.ts';

/** Where tools are defined for a conversation. */
export const tool_scope = 'packages/runtime/src/';

/** The one file that may call defineTool: it limits the tool's name. */
export const tool_definer = 'packages/runtime/src/tools/define.ts';

export const define_tool_message =
	'Define tools with define_tool from packages/runtime/src/tools/define.ts, not defineTool: it limits the name to the tools listed in the registry (packages/domain/src/registry.ts).';

/**
 * Every tool a conversation can be given is listed in the registry.
 * define_tool enforces that by type, so nothing else in the runtime
 * may reach pi-durable's defineTool. Returns the lines that name it.
 */
export function define_tool_lines(
	file: string,
	source: string,
): number[] {
	const lines: number[] = [];

	for (const region of script_regions(file, source)) {
		const visit = (node: ts.Node) => {
			if (ts.isIdentifier(node) && node.text === 'defineTool') {
				lines.push(line_of(source, region, node));
			}

			ts.forEachChild(node, visit);
		};

		visit(region.parsed);
	}

	return lines;
}

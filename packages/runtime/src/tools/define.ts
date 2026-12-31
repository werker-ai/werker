import type { JsonValue } from '@earendil-works/chord/json';
import {
	defineTool,
	type ToolRegistration,
} from '@earendil-works/pi-durable';
import type { ToolName } from '@werkerai/domain';

/**
 * Types a tool, as pi-durable's defineTool does, and limits its name
 * to the tools the registry lists (`tools` in @werkerai/domain). The
 * only place defineTool is called: a tool the registry does not list
 * does not compile.
 */
export function define_tool<
	Parameters extends object,
	Details extends JsonValue = JsonValue,
>(
	tool: ToolRegistration<Parameters, Details> & {
		readonly name: ToolName;
	},
) {
	return defineTool(tool);
}

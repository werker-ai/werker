import {
	renderToolSignature,
	toCodemodeIdentifier,
} from '@earendil-works/pi-codemode';
import type { ApiOperation } from '@werkerai/domain';

/** The name a script calls an operation by: `runs.list` is `runs_list`. */
export const script_name = (operation: string) =>
	toCodemodeIdentifier(operation);

/** An operation as a script's author reads it. */
export const script_declaration = ({
	name,
	summary,
	input,
}: ApiOperation) =>
	`// ${summary}\n${renderToolSignature(
		{ name, inputSchema: { ...input } },
		{ inputMaxChars: 8000 },
	)}`;

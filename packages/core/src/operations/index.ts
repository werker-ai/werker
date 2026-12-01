import * as agents from './agents.ts';
import * as answers from './answers.ts';
import type { Operation } from './define.ts';
import * as factories from './factories.ts';
import * as projects from './projects.ts';
import * as runs from './runs.ts';
import * as schedules from './schedules.ts';
import * as workflows from './workflows.ts';
import * as workspace from './workspace.ts';

export {
	OperationError,
	type Caller,
	type Operation,
	type OperationFailure,
	type OperationKind,
	type OperationScope,
} from './define.ts';

export {
	list_query_schema,
	resumes_schema,
	schedule_target_schema,
	time_zone_schema,
	workflow_step_schema,
} from './schemas.ts';

/** Every operation, by what it is called in the app's own code. */
export const operate = {
	...workspace,
	...runs,
	...answers,
	...agents,
	...workflows,
	...schedules,
	...factories,
	...projects,
};

/** Every operation, for callers that name one: the API, CLI and MCP. */
export const operations: readonly Operation[] =
	Object.values(operate);

export const find_operation = (name: string) =>
	operations.find((operation) => operation.name === name);

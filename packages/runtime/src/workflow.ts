import {
	defineExtension,
	defineTask,
} from '@earendil-works/pi-durable';
import { define_workflow_tool } from './workflow/define-workflow.ts';
import { generate_phase } from './workflow/generate-phase.ts';
import { request_details } from './workflow/request-details.ts';
import { step_phase } from './workflow/step-phase.ts';
import { step_tools } from './workflow/step-tools.ts';
import {
	end_task,
	initial_checkpoint,
	type Checkpoint,
} from './workflow/task.ts';
import type {
	WorkflowDependencies,
	WorkflowResult,
	WorkflowTaskInput,
} from './workflow/types.ts';

export { needed_setup } from './workflow/define-workflow.ts';

export { creation_prompt } from './workflow/generate-brief.ts';

export { asked_details } from './workflow/request-details.ts';

export { prompt_for } from './workflow/step-brief.ts';

export type {
	EquipmentStore,
	GeneratedWorkflowStore,
	Inspection,
	Planning,
	SpanHooks,
	StepReport,
	StepReports,
	WorkflowResult,
	WorkflowTaskInput,
} from './workflow/types.ts';

export const workflow_task_kind = 'werker.workflow';

/**
 * A workflow as one durable task. An optional first phase generates
 * the steps from a description; each step is then an agent in a child
 * conversation the task owns. The checkpoint holds the steps, the step
 * index and the outputs so far, so a restart resumes where it was.
 */
export function workflow_extension(
	dependencies: WorkflowDependencies,
) {
	const steps = step_tools(dependencies);
	const define_workflow = define_workflow_tool(dependencies);

	const generate_extension = defineExtension({
		name: 'werker-generate',
		tools: [define_workflow, request_details],
	});

	const workflow_task = defineTask<
		WorkflowTaskInput,
		Checkpoint,
		WorkflowResult
	>({
		name: workflow_task_kind,
		version: 3,
		initial: initial_checkpoint,
		phases: {
			generate: generate_phase(dependencies, {
				define_workflow,
				generate_extension,
			}),
			step: step_phase(dependencies, steps),
		},
		abort: (_task, runtime, context) =>
			end_task({ runtime, context }, { status: 'aborted' }),
	});

	return {
		workflow_task,
		extension: defineExtension({
			name: 'werker-workflow',
			tasks: [workflow_task],
		}),
		generate_extension,
		step_extension: steps.step_extension,
	};
}

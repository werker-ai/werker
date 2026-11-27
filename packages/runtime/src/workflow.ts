import {
	defineExtension,
	defineTask,
} from '@earendil-works/pi-durable';
import { define_factory_tool } from './workflow/define-factory.ts';
import { define_team_tool } from './workflow/define-team.ts';
import { define_workflow_tool } from './workflow/define-workflow.ts';
import { generate_phase } from './workflow/generate-phase.ts';
import { look_up_tool } from './workflow/look-up.ts';
import { propose_brief_tool } from './workflow/propose-brief.ts';
import { request_details } from './workflow/request-details.ts';
import { starter_phase } from './workflow/starter/phase.ts';
import { propose_starter_change_tool } from './workflow/starter/propose.ts';
import { step_phase } from './workflow/step-phase.ts';
import { step_tools } from './workflow/step-tools.ts';
import {
	end_task,
	initial_checkpoint,
	type Checkpoint,
} from './workflow/task.ts';
import { team_phase } from './workflow/team-phase.ts';
import type {
	WorkflowDependencies,
	WorkflowResult,
	WorkflowTaskInput,
} from './workflow/types.ts';

export type {
	EquipmentStore,
	FactoryCreation,
	GeneratedWorkflowStore,
	Inspection,
	Lookups,
	Planning,
	Shaped,
	SpanHooks,
	StarterChangeContext,
	StarterChangeRun,
	StepReport,
	StepReports,
	TeamSetup,
	WorkflowResult,
	WorkflowTaskInput,
} from './workflow/types.ts';

export const workflow_task_kind = 'werker.workflow';

/**
 * A workflow as one durable task. An optional first phase generates
 * the steps from a description; each step is then an agent in a child
 * conversation the task owns. The checkpoint holds the steps, the step
 * index and the outputs so far, so a restart resumes where it was. A
 * run that sets up a factory's team has one phase instead, which
 * writes the team from the brief; a run that changes a starter by
 * asking has one that proposes the change.
 */
export function workflow_extension(
	dependencies: WorkflowDependencies,
) {
	const steps = step_tools(dependencies);
	const define_workflow = define_workflow_tool(dependencies);

	const define_factory = define_factory_tool(dependencies);

	const propose_brief = propose_brief_tool(
		!!dependencies.factories,
		dependencies.planning.picked,
	);

	const look_up = look_up_tool(dependencies.lookups);
	const define_team = define_team_tool(dependencies.team);

	const propose_starter_change = propose_starter_change_tool(
		dependencies.starter,
	);

	// Each generator conversation is configured with its own tools of
	// these: creation never has define_team or propose_starter_change,
	// nor a team setup or a starter change the others.
	const generate_extension = defineExtension({
		name: 'werker-generate',
		tools: [
			define_workflow,
			define_factory,
			request_details,
			propose_brief,
			look_up,
			define_team,
			propose_starter_change,
		],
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
				define_factory,
				propose_brief,
				look_up,
				generate_extension,
			}),
			step: step_phase(dependencies, steps),
			team: team_phase(dependencies, {
				define_team,
				generate_extension,
			}),
			starter: starter_phase(dependencies, {
				propose_starter_change,
				generate_extension,
			}),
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

import {
	list_agent_roles,
	load_agent_equipment,
	load_run_plan,
	load_run_workflow,
	load_step_report,
	save_agent_equipment,
	save_generated_workflow,
	save_step_report,
} from '@werkerai/db';
import {
	step_files,
	type SavedProject,
} from '../../project/files.ts';
import type {
	EquipmentStore,
	GeneratedWorkflowStore,
	StepReports,
} from '../../workflow.ts';
import type { RunScope } from '../scope.ts';

/**
 * Where the run's generated agents and workflow are kept. `saved_as`
 * is told what was generated ("agent" or "workflow") before it is
 * saved.
 */
export function workflow_store(
	scope: RunScope,
	saved_as: (kind: string) => void,
): GeneratedWorkflowStore {
	const { db, workspace_id, run_id } = scope;

	return {
		save: async (generated, plan) => {
			saved_as(generated.kind ?? 'workflow');
			// Saves the agents and workflow, the run's snapshot, and
			// the plan with its schedule.
			await save_generated_workflow(
				db,
				workspace_id,
				run_id,
				generated,
				plan,
			);
		},
		load: () => load_run_workflow(db, workspace_id, run_id),
		plan: () => load_run_plan(db, workspace_id, run_id),
		agents: () => list_agent_roles(db, workspace_id),
	};
}

/** Saved procedures (equipment) of the workspace's agents. */
export function equipment_store(scope: RunScope): EquipmentStore {
	return {
		load: (agent_id) =>
			load_agent_equipment(scope.db, scope.workspace_id, agent_id),
	};
}

/**
 * Where the run's step reports are kept. When a step finishes,
 * `save_project` saves the sandbox's working folder as the next
 * version of the run's project, and the files the step listed are
 * recorded as files of that version. `resume` is which resume of the
 * run the steps belong to.
 */
export function step_reports(
	scope: RunScope,
	save_project:
		| ((
				summary: string,
				required: boolean,
		  ) => Promise<SavedProject | null>)
		| undefined,
	resume: number,
): StepReports {
	const { db, workspace_id, run_id } = scope;

	return {
		save: async (position, name, report, agent_id) => {
			// What the step left in /work becomes the project's next
			// version; the files it listed are files of that version.
			const saved =
				report.status === 'done' || report.files.length
					? ((await save_project?.(
							`${name}: ${report.summary}`,
							report.files.length > 0,
						)) ?? null)
					: null;

			const files = step_files(report.files, saved);

			await save_step_report(db, workspace_id, run_id, {
				resume,
				position,
				name,
				status: report.status,
				summary: report.summary,
				reason: report.reason,
				account: report.account,
				files,
			});

			// Equipment: what the agent worked out, for its next run.
			if (agent_id && report.procedure) {
				await save_agent_equipment(db, workspace_id, {
					agent_id,
					procedure: report.procedure,
					run_id,
				});
			}
		},
		load: async (position) => {
			const saved = await load_step_report(
				db,
				workspace_id,
				run_id,
				resume,
				position,
			);

			return saved
				? {
						status: saved.status,
						summary: saved.summary,
						reason: saved.reason,
						files: saved.paths,
						// Saved as equipment when it was first reported.
						procedure: null,
						account: saved.account,
					}
				: undefined;
		},
	};
}

import type { Sandbox } from '@werkerai/connections';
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
import { read_step_files } from '../files.ts';
import type {
	EquipmentStore,
	GeneratedWorkflowStore,
	StepReports,
} from '../workflow.ts';
import type { RunScope } from './scope.ts';

/**
 * Where the run's generated agents and workflow are kept. `saved_as`
 * is told what was generated ("agent" or "workflow") before it is
 * saved.
 */
export function workflow_store(
	scope: RunScope,
	saved_as: (kind: string) => void,
): GeneratedWorkflowStore {
	const { db, tenant_id, run_id } = scope;

	return {
		save: async (generated, plan) => {
			saved_as(generated.kind ?? 'workflow');
			// Saves the agents and workflow, the run's snapshot, and
			// the plan with its schedule.
			await save_generated_workflow(
				db,
				tenant_id,
				run_id,
				generated,
				plan,
			);
		},
		load: () => load_run_workflow(db, tenant_id, run_id),
		plan: () => load_run_plan(db, tenant_id, run_id),
		agents: () => list_agent_roles(db, tenant_id),
	};
}

/** Saved procedures (equipment) of the tenant's agents. */
export function equipment_store(scope: RunScope): EquipmentStore {
	return {
		load: (agent_id) =>
			load_agent_equipment(scope.db, scope.tenant_id, agent_id),
	};
}

/**
 * Where the run's step reports are kept, with the files each step
 * listed, copied out of `sandbox`. `resume` is which resume of the
 * run the steps belong to.
 */
export function step_reports(
	scope: RunScope,
	sandbox: Sandbox | null,
	resume: number,
): StepReports {
	const { db, tenant_id, run_id } = scope;

	return {
		save: async (position, name, report, agent_id) => {
			const files = await read_step_files(sandbox, report.files);

			await save_step_report(db, tenant_id, run_id, {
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
				await save_agent_equipment(db, tenant_id, {
					agent_id,
					procedure: report.procedure,
					run_id,
				});
			}
		},
		load: async (position) => {
			const saved = await load_step_report(
				db,
				tenant_id,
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

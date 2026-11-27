import type { SandboxChange } from '@werkerai/connections';
import type { AuditEventInput } from '@werkerai/domain';
import type { SandboxFacts } from '../run/audit.ts';

/**
 * A preview's sandbox was created, started, stopped or deleted: the
 * same events a run's sandbox has, so its time is counted the same
 * way, with the project where a run's event has the run.
 */
export function preview_sandbox_changed(
	change: SandboxChange,
	preview: { id: string; project_id: string },
	about: {
		/** The sandbox's name at the provider. */
		sandbox: string;
		/** What it was started with; left out when not known. */
		facts?: SandboxFacts;
		/** A worker's sweep removed it, not the preview's own end. */
		swept?: boolean;
	},
): AuditEventInput {
	const label = preview.project_id.slice(0, 8);

	return {
		action: `sandbox.${change}`,
		source: 'system',
		message: about.swept
			? `A leftover preview sandbox of project ${label} was swept.`
			: `Sandbox ${change} for a preview of project ${label}.`,
		entities: [
			{
				type: 'sandbox',
				id: about.sandbox,
				label: about.sandbox,
				role: 'primary',
			},
			{ type: 'project', id: preview.project_id, label },
		],
		data: {
			...about.facts,
			preview_id: preview.id,
			swept: about.swept ?? false,
		},
	};
}

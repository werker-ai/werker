import {
	load_starter_change,
	save_starter_proposal,
	type RunForExecution,
	type StarterChangeSource,
} from '@werkerai/db';
import type {
	AuditEventInput,
	StarterProposal,
} from '@werkerai/domain';
import {
	settle_preset_proposal,
	settle_starter_proposal,
} from '@werkerai/rules';
import type { StarterChangeRun } from '../workflow.ts';
import { audit, run_entity } from './audit.ts';
import type { RunScope } from './scope.ts';

/** What a starter change's audit events say about it. */
function facts(source: StarterChangeSource) {
	return {
		change_id: source.change_id,
		starter_id: source.starter_id,
		starter_name: source.starter_name,
	};
}

/** What is being changed, in words. */
const named = (source: StarterChangeSource) =>
	source.target === 'presets'
		? 'the role presets'
		: `the starter ${source.starter_name}`;

/** A change to a starter was proposed, waiting for the person. */
export function starter_change_proposed(
	source: StarterChangeSource,
	run_id: string,
	proposal: StarterProposal,
): AuditEventInput {
	return {
		action: 'factory.starter_change_proposed',
		source: 'system',
		message:
			`Proposed a change to ${named(source)}: ${proposal.summary}`.slice(
				0,
				500,
			),
		entities: [run_entity(run_id)],
		data: {
			...facts(source),
			members_before: source.content.members.length,
			members_after: proposal.content.members.length,
		},
	};
}

/** Asking for a change to a starter ended with nothing proposed. */
export function starter_change_failed(
	source: StarterChangeSource,
	run_id: string,
	reason: string,
): AuditEventInput {
	return {
		action: 'factory.starter_change_failed',
		source: 'system',
		level: 'warning',
		message: `No change to ${named(source)} was proposed; it is as it was.`,
		entities: [run_entity(run_id)],
		data: { ...facts(source), reason: reason.slice(0, 500) },
	};
}

/** What a saved proposal is called when its own summary is not at hand. */
const proposal_saved = (source: StarterChangeSource) =>
	`Proposed a change to ${named(source)}, waiting to be applied or discarded.`;

/**
 * A starter change run's request, as its workflow task is given it.
 * What a proposal may use was decided when the request was queued.
 */
export function starter_change_store(
	scope: RunScope,
): StarterChangeRun {
	const { db, tenant_id, run_id, run_attempts } = scope;
	// The summary this attempt saved; another reads only that one was.
	let summary: string | null = null;

	const load = async () => {
		const source = await load_starter_change(db, tenant_id, run_id);

		if (!source)
			throw new Error('This run does not change a starter.');

		return source;
	};

	return {
		context: async () => {
			const source = await load();

			return {
				target: source.target,
				starter_name: source.starter_name,
				starter_description: source.starter_description,
				request: source.request,
				content: source.content,
				offered_models: source.offered_models,
				offered_tools: source.offered_tools,
			};
		},
		save: async (proposal) => {
			const source = await load();

			const offer = {
				models: source.offered_models,
				tools: source.offered_tools,
			};

			const settled = {
				content:
					source.target === 'presets'
						? settle_preset_proposal(source.content, proposal.content)
						: settle_starter_proposal(
								source.content,
								proposal.content,
								offer,
							),
				summary: proposal.summary,
			};

			const written = await save_starter_proposal(
				db,
				tenant_id,
				run_id,
				run_attempts,
				settled,
			);

			if (!written) return;

			summary = proposal.summary;
			audit(scope, starter_change_proposed(source, run_id, settled));
		},
		saved: async () => {
			if (summary) return summary;

			const source = await load();

			return source.proposed ? proposal_saved(source) : null;
		},
		failed: (reason) => {
			void load()
				.then((source) =>
					audit(scope, starter_change_failed(source, run_id, reason)),
				)
				.catch(() => {});
		},
	};
}

/** The request a run proposes a starter change for, when it does; else undefined. */
export function run_starter_change(
	scope: RunScope,
	run: Pick<RunForExecution, 'starter_change'>,
): StarterChangeRun | undefined {
	return run.starter_change ? starter_change_store(scope) : undefined;
}

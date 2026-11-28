import {
	load_starter_change,
	save_starter_proposal,
	type RunForExecution,
	type StarterChangeSource,
} from '@werkerai/db';
import type {
	AuditEventInput,
	FactoryStarterContent,
	StarterProposal,
} from '@werkerai/domain';
import {
	factory_content,
	settle_factory_proposal,
	settle_preset_proposal,
	settle_starter_proposal,
	work_brief_text,
	type OfferedImage,
} from '@werkerai/rules';
import type { StarterChangeRun } from '../workflow.ts';
import { audit, run_entity } from './audit.ts';
import type { RunScope } from './scope.ts';
import { apply_fitted_team } from './team-fit.ts';

/** What a change's audit events say about it. */
function facts(source: StarterChangeSource): Record<string, string> {
	return source.factory
		? { change_id: source.change_id, factory_id: source.factory.id }
		: {
				change_id: source.change_id,
				starter_id: source.starter_id,
				starter_name: source.starter_name,
			};
}

/** What is being changed, in words. */
function named(source: StarterChangeSource) {
	if (source.target === 'presets') return 'the role presets';

	return source.target === 'factory'
		? `the team of ${source.starter_name}`
		: `the starter ${source.starter_name}`;
}

/** The run, and the factory whose team it changes, as events name them. */
function entities(source: StarterChangeSource, run_id: string) {
	return [
		run_entity(run_id),
		...(source.factory
			? [
					{
						type: 'factory',
						id: source.factory.id,
						label: source.factory.name,
						role: 'primary',
					} as const,
				]
			: []),
	];
}

/** The members and room settings the change works from, now. */
export function content_of(
	source: StarterChangeSource,
): FactoryStarterContent {
	if (source.factory) return factory_content(source.factory);

	if (!source.content)
		throw new Error('The change has nothing to change.');

	return source.content;
}

/** A change was proposed, waiting for the person (or applied by itself). */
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
		entities: entities(source, run_id),
		data: {
			...facts(source),
			members_before: content_of(source).members.length,
			members_after: proposal.content.members.length,
		},
	};
}

/** Asking for a change ended with nothing proposed. */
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
		entities: entities(source, run_id),
		data: { ...facts(source), reason: reason.slice(0, 500) },
	};
}

/** What a saved proposal is called when its own summary is not at hand. */
const proposal_saved = (source: StarterChangeSource) =>
	`Proposed a change to ${named(source)}, waiting to be applied or discarded.`;

/** What the person asked for is to be read against: a factory's brief. */
function description_of(source: StarterChangeSource) {
	if (!source.factory) return source.starter_description;

	return [
		source.factory.description.trim(),
		work_brief_text(source.factory.brief),
	]
		.filter(Boolean)
		.join('\n\n');
}

/** A proposal settled as its target saves it. */
function settled_of(
	source: StarterChangeSource,
	proposal: StarterProposal,
	images: readonly OfferedImage[],
): StarterProposal {
	const content = content_of(source);

	const offer = {
		models: source.offered_models,
		tools: source.offered_tools,
	};

	if (source.target === 'presets')
		return {
			content: settle_preset_proposal(content, proposal.content),
			summary: proposal.summary,
		};

	return {
		content:
			source.target === 'factory'
				? settle_factory_proposal(
						content,
						proposal.content,
						offer,
						images,
					)
				: settle_starter_proposal(content, proposal.content, offer),
		summary: proposal.summary,
	};
}

/**
 * A change-by-asking run's request, as its workflow task is given it.
 * What a proposal may use was decided when the request was queued;
 * `images` is what a factory member's sandbox can start from. A new
 * factory's fitted team is applied as soon as it is saved.
 */
export function starter_change_store(
	scope: RunScope,
	images: readonly OfferedImage[] = [],
): StarterChangeRun {
	const { db, tenant_id, run_id, run_attempts } = scope;
	// The summary this attempt saved; another reads only that one was.
	let summary: string | null = null;

	const load = async () => {
		const source = await load_starter_change(db, tenant_id, run_id);

		if (!source)
			throw new Error('This run does not propose a change.');

		return source;
	};

	return {
		context: async () => {
			const source = await load();

			return {
				target: source.target,
				starter_name: source.starter_name,
				starter_description: description_of(source),
				request: source.request,
				content: content_of(source),
				offered_models: source.offered_models,
				offered_tools: source.offered_tools,
				images: source.target === 'factory' ? images : [],
				fitting: source.auto_apply,
			};
		},
		save: async (proposal) => {
			const source = await load();
			const settled = settled_of(source, proposal, images);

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

			if (source.auto_apply && source.factory)
				await apply_fitted_team(scope, source, settled);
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

/** The request a run proposes a change for, when it does; else undefined. */
export function run_starter_change(
	scope: RunScope,
	run: Pick<RunForExecution, 'starter_change'>,
	images: readonly OfferedImage[] = [],
): StarterChangeRun | undefined {
	return run.starter_change
		? starter_change_store(scope, images)
		: undefined;
}

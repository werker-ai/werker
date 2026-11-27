import {
	apply_team_setup,
	load_team_setup,
	type InstanceSettings,
	type RunForExecution,
	type TeamSetupSource,
} from '@werkerai/db';
import type { AuditEventInput } from '@werkerai/domain';
import {
	member_tools_offered,
	team_setup_context,
	team_summary,
	work_brief_text,
} from '@werkerai/rules';
import type { TeamSetup } from '../workflow.ts';
import { audit, run_entity } from './audit.ts';
import type { RunScope } from './scope.ts';

/** The factory and the run, as a team setup's audit events name them. */
function entities(source: TeamSetupSource, run_id: string) {
	return [
		{
			type: 'factory',
			id: source.factory_id,
			label: source.factory_name,
			role: 'primary',
		},
		run_entity(run_id),
	] as const;
}

/** The team of a factory was written from its brief. */
export function team_set_up(
	source: TeamSetupSource,
	run_id: string,
	specialists: number,
): AuditEventInput {
	return {
		action: 'factory.team_set_up',
		source: 'system',
		message: `Set up the team of ${source.factory_name} from its brief: a lead and ${specialists} ${specialists === 1 ? 'specialist' : 'specialists'}.`,
		entities: entities(source, run_id),
		data: { specialists, members_before: source.members.length },
	};
}

/** Writing a factory's team from its brief ended with the team as it was. */
export function team_setup_failed(
	source: TeamSetupSource,
	run_id: string,
	reason: string,
): AuditEventInput {
	return {
		action: 'factory.team_setup_failed',
		source: 'system',
		level: 'warning',
		message: `The team of ${source.factory_name} was not set up from its brief; it is as it was.`,
		entities: entities(source, run_id),
		data: { reason: reason.slice(0, 500) },
	};
}

/** The members of a written team, in a few markdown lines. */
function written_summary(source: TeamSetupSource) {
	const seat = (member: TeamSetupSource['members'][number]) => ({
		name: member.name,
		responsibilities: member.responsibilities,
		instructions: member.instructions,
		tools: member.allowed_tools,
	});

	const lead = source.members.find(
		(member) => member.role === 'lead',
	);

	if (!lead) return 'The team was written.';

	return team_summary({
		lead: seat(lead),
		specialists: source.members
			.filter((member) => member.role === 'member')
			.map(seat),
	});
}

/**
 * A team setup run's factory, as its workflow task is given it.
 * `offered` is the member tools the tenant's setup has in this run.
 */
export function team_setup_store(
	scope: RunScope,
	offered: readonly string[],
	/** The images a member's sandbox can start from. */
	images: TeamSetup['images'] = [],
): TeamSetup {
	const { db, tenant_id, run_id, run_attempts } = scope;

	const load = async () => {
		const source = await load_team_setup(db, tenant_id, run_id);

		if (!source) throw new Error('This run does not set up a team.');

		return source;
	};

	return {
		images,
		context: async () => {
			const source = await load();

			const context = team_setup_context({
				factory_name: source.factory_name,
				// The purpose, then what done means and what was assumed,
				// as the generator reads them (team_instructions).
				brief: [
					source.brief.trim(),
					work_brief_text(source.work_brief),
				]
					.filter(Boolean)
					.join('\n\n'),
				members: source.members,
				offered,
				preset_tools: source.preset_tools,
			});

			if (!context) throw new Error('The factory has no lead.');

			return context;
		},
		save: async (team) => {
			const source = await load();

			const written = await apply_team_setup(
				db,
				tenant_id,
				run_id,
				run_attempts,
				team,
			);

			if (written)
				audit(
					scope,
					team_set_up(source, run_id, team.specialists.length),
				);
		},
		saved: async () => {
			const source = await load();

			return source.applied ? written_summary(source) : null;
		},
		failed: (reason) => {
			void load()
				.then((source) =>
					audit(scope, team_setup_failed(source, run_id, reason)),
				)
				.catch(() => {});
		},
	};
}

/**
 * The factory whose team a run writes, when it is a team setup; else
 * undefined. `given` is the capability and service tools the run was
 * given, and a sandbox host means members can be allowed the shell.
 */
export function run_team(
	scope: RunScope,
	run: Pick<RunForExecution, 'team_setup'>,
	given: readonly string[],
	settings: Pick<InstanceSettings, 'sandbox_host'>,
	/** The images a sandbox can start from. */
	images: TeamSetup['images'] = [],
): TeamSetup | undefined {
	return run.team_setup
		? team_setup_store(
				scope,
				member_tools_offered(given, !!settings.sandbox_host),
				settings.sandbox_host ? images : [],
			)
		: undefined;
}

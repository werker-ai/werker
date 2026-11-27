import {
	get_factory_starter,
	get_run_factory,
	insert_factory,
	list_factory_presets,
	queue_team_setup,
	record_team_setup_failure,
	run_factory_id,
	type InstanceSettings,
	type RunForExecution,
} from '@werkerai/db';
import type {
	AuditEventInput,
	FactoryInput,
	FactoryMemberInput,
	FactoryPreset,
} from '@werkerai/domain';
import {
	member_tools_offered,
	resolve_starter_members,
} from '@werkerai/rules';
import { usable_model_ids } from '../factory-model.ts';
import type { FactoryCreation } from '../workflow.ts';
import { audit, run_entity } from './audit.ts';
import { planner_ref, type Planner } from './planner.ts';
import type { RunScope } from './scope.ts';

/**
 * A new factory's starting team, as New factory makes it: the lead
 * preset and one specialist preset, on the model the work was
 * described with. A specialist without tools of its own in its preset
 * starts with every tool the tenant offers; a lead with none.
 */
export function starting_team(
	presets: readonly FactoryPreset[],
	model_id: string,
	offered: readonly string[],
): FactoryMemberInput[] {
	return (['lead', 'member'] as const).map((role) => {
		const preset = presets.find((item) => item.role === role);

		const tools =
			preset?.allowed_tools ?? (role === 'member' ? offered : []);

		return {
			agent_id: role === 'lead' ? 'preset:lead' : 'preset:member',
			role,
			responsibilities: preset?.responsibilities ?? '',
			model_id,
			allowed_tools: offered.filter((tool) => tools.includes(tool)),
		};
	});
}

/** A model and the connection a run reaches it through. */
type ModelOf = Pick<RunForExecution, 'connection_id' | 'model_id'>;

/**
 * A factory was created from a description, for the audit log;
 * `starter` names the starter its team came from, when one was picked.
 */
export function factory_created(
	run_id: string,
	factory: { id: string; name: string },
	starter?: { id: string; name: string },
): AuditEventInput {
	const from = starter
		? `a description and the starter ${starter.name}`
		: 'a description';

	return {
		action: 'factory.saved',
		source: 'system',
		message: `Created factory ${factory.name} from ${from}.`,
		entities: [
			{
				type: 'factory',
				id: factory.id,
				label: factory.name,
				role: 'primary',
			},
			run_entity(run_id),
		],
		data: {
			created: true,
			from: 'description',
			...(starter && { starter_id: starter.id }),
		},
	};
}

/** The run that creates a factory: its model and what was picked. */
type CreatingRun = Pick<RunForExecution, 'model_id' | 'picks'>;

/**
 * The team a described factory starts with. A starter picked on /new
 * gives its members, checked against what the tenant offers now (a
 * model it no longer offers becomes the run's), and its room
 * settings. Without one, or when it was deleted since, the starting
 * team, which a team setup then writes from the brief.
 */
export async function created_team(
	{ db, tenant_id }: Pick<RunScope, 'db' | 'tenant_id'>,
	run: CreatingRun,
	offered: readonly string[],
): Promise<
	Pick<
		FactoryInput,
		'members' | 'teams' | 'settings' | 'starter_id'
	> & {
		starter?: { id: string; name: string };
	}
> {
	const picked = run.picks?.starter;

	const starter = picked
		? await get_factory_starter(db, tenant_id, picked.id)
		: undefined;

	if (!starter)
		return {
			members: starting_team(
				await list_factory_presets(db, tenant_id),
				run.model_id,
				offered,
			),
		};

	const models = await usable_model_ids(db, tenant_id);

	return {
		members: resolve_starter_members(
			starter.members,
			{
				// The run's model first: the one a gone model falls back to.
				models: [
					run.model_id,
					...models.filter((id) => id !== run.model_id),
				],
				tools: offered,
			},
			starter.teams,
		),
		teams: starter.teams,
		settings: {
			conversation_prompt: starter.conversation_prompt,
			turn_limit: starter.turn_limit,
			listen: starter.listen,
		},
		starter_id: starter.id,
		starter: { id: starter.id, name: starter.name },
	};
}

/**
 * Where a described run makes a factory when its generator decides
 * the work is a team's. `offered` is the member tools the tenant's
 * setup has; `saved_as` is told what was made before it is saved.
 */
export function factory_creation(
	scope: RunScope,
	run: CreatingRun & { team_writer: ModelOf },
	offered: readonly string[],
	saved_as: (kind: string) => void,
): FactoryCreation {
	const { db, tenant_id, run_id } = scope;
	const id = run_factory_id(run_id);

	return {
		create: async ({ name, description, brief }) => {
			saved_as('factory');

			// A replay finds the factory made and makes nothing more.
			if (await get_run_factory(db, tenant_id, run_id)) return;

			const { starter, ...team } = await created_team(
				scope,
				run,
				offered,
			);

			await insert_factory(db, tenant_id, {
				id,
				name,
				description,
				brief,
				...team,
			});
			audit(scope, factory_created(run_id, { id, name }, starter));

			// A starter's team is written already: nothing to set up.
			if (starter) return;

			// The factory exists whether or not its team can be set up:
			// its page says why not, and offers to try again.
			try {
				await queue_team_setup(db, tenant_id, {
					factory_id: id,
					connection_id: run.team_writer.connection_id,
					model_id: run.team_writer.model_id,
				});
			} catch (cause) {
				await record_team_setup_failure(
					db,
					tenant_id,
					id,
					cause instanceof Error ? cause.message : String(cause),
				).catch(() => {});
			}
		},
		created: () => get_run_factory(db, tenant_id, run_id),
	};
}

/**
 * Where a run makes a factory: only a run that creates work from a
 * description can. `given` is the capability and service tools the run
 * was given, and a sandbox host means members can be allowed the shell.
 */
export function run_factories(
	scope: RunScope,
	run: CreatingRun &
		Pick<RunForExecution, 'generate'> & {
			/** The model that writes the team: the planning model, or the run's. */
			team_writer: ModelOf;
		},
	given: readonly string[],
	settings: Pick<InstanceSettings, 'sandbox_host'>,
	saved_as: (kind: string) => void,
): FactoryCreation | undefined {
	return run.generate
		? factory_creation(
				scope,
				run,
				member_tools_offered(given, !!settings.sandbox_host),
				saved_as,
			)
		: undefined;
}

/**
 * What creation is given beside its brief: the model that plans, when
 * the tenant set one, and where it makes a factory. Writing a team is
 * planning, so the planning model writes it; without one, the run's.
 */
export function creation_parts(
	scope: RunScope,
	{
		run,
		planner,
	}: {
		run: Pick<
			RunForExecution,
			'connection_id' | 'model_id' | 'generate' | 'picks'
		>;
		planner: Planner | undefined;
	},
	given: readonly string[],
	{
		settings,
		saved_as,
	}: {
		settings: Pick<InstanceSettings, 'sandbox_host'>;
		saved_as: (kind: string) => void;
	},
) {
	return {
		planner: planner_ref(planner),
		factories: run_factories(
			scope,
			{ ...run, team_writer: planner ?? run },
			given,
			settings,
			saved_as,
		),
	};
}

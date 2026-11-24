import {
	Harness,
	type Extension,
	type HarnessOptions,
} from '@earendil-works/pi-durable';
import { openNodeSqliteStorage } from '@earendil-works/pi-durable/storage/sqlite/node';
import { models_for } from '@werkerai/connections';
import {
	factory_turn_room,
	read_instance_settings,
	type InstanceSettings,
} from '@werkerai/db';
import { join } from 'node:path';
import { sandbox_target } from '../sandbox/host.ts';
import { no_sandbox, open_sandbox } from '../sandbox/open.ts';
import { workflow_extension } from '../workflow.ts';
import type { RunClaim } from './claim.ts';
import {
	load_connections,
	type RunConnections,
} from './connections.ts';
import { answer_of, log } from './events.ts';
import { creation_parts } from './factory.ts';
import { usage_saver, type RunHeld } from './finish.ts';
import { load_run, type RunModel } from './load.ts';
import { load_planner, type Planner } from './planner.ts';
import { run_planning, step_abilities } from './planning.ts';
import { run_room } from './room.ts';
import type { RunScope } from './scope.ts';
import {
	equipment_store,
	step_reports,
	workflow_store,
} from './stores.ts';
import { run_team } from './team.ts';
import { bind_tools, type RunTools } from './tools.ts';
import { run_trace } from './trace.ts';

/** How the run's harness is opened: its model, registry and extensions. */
function harness_options(
	run_id: string,
	{ run, key }: RunModel,
	tools: RunTools,
	workflow: Extension,
	planner: Planner | undefined,
): HarnessOptions {
	return {
		// The run's own connection first: one key is kept per provider.
		models: models_for(
			{ adapter: run.adapter, base_url: run.base_url, key },
			...(planner ? [planner] : []),
		),
		registry: tools.registry,
		// The generator's tool is selected only where generation runs.
		settings: {
			extensions: [tools.codemode, tools.capabilities, workflow],
		},
		onReport: (report) => log(run_id, `report ${report.kind}`),
	};
}

/** Whether the run gets a sandbox: writing a team runs no commands. */
const has_shell = (
	run: RunModel['run'],
	connections: Pick<RunConnections, 'permits'>,
) => !run.team_setup && connections.permits('shell');

/** What the finishing message calls the run before anything is generated. */
function first_kind(run: RunModel['run']) {
	if (run.team_setup) return 'team setup';

	return run.agent_id ? 'agent' : 'workflow';
}

/**
 * Everything a claimed run needs before it takes a turn, in the order
 * it has to be made: the run and its connections, then its sandbox,
 * then its tools, then the workflow task and the harness that runs
 * it. `held` is given the sandbox and the usage writer as each
 * exists, so a failure part-way still ends the run properly.
 */
export async function set_up_run(
	scope: RunScope,
	claim: RunClaim,
	held: RunHeld,
) {
	const { db, tenant_id, run_id } = scope;
	const model = await load_run(scope);
	const { run } = model;
	const planner = await load_planner(scope, run);
	const connections = await load_connections(scope);
	const settings = await read_instance_settings(db);

	// The instance's settings when this run has a sandbox.
	const sandbox_settings: InstanceSettings | null =
		settings.sandbox_host && has_shell(run, connections)
			? settings
			: null;

	const target = sandbox_settings
		? await sandbox_target(db, settings, scope.master_key)
		: null;

	const opened = target
		? open_sandbox(scope, target, settings, model, connections)
		: no_sandbox;

	held.sandbox = opened.sandbox;
	claim.renews_with(opened.refresh_git_grants);
	const tools = await bind_tools(scope, connections, opened);
	const room = await factory_turn_room(db, tenant_id, run_id);
	const trace = run_trace(scope, run, room ? 'factory_turn' : 'step');
	// The harness and the workflow task need each other.
	let harness_ref: Harness | undefined;
	// What the finishing message calls the run; generation may change it.
	const definition = { kind: first_kind(run) };

	const saved_as = (kind: string) =>
		Object.assign(definition, { kind });

	const workflow = workflow_extension({
		spans: trace.hooks,
		room: room ? run_room(scope, room) : undefined,
		team: run_team(scope, run, tools.given, settings),
		...creation_parts(scope, { run, planner }, tools.given, {
			settings,
			saved_as,
		}),
		harness: () => harness_ref!,
		answer_of,
		log: (kind, text, data) => scope.events.record(kind, text, data),
		store: workflow_store(scope, saved_as),
		equipment: equipment_store(scope),
		reports: step_reports(scope, opened.sandbox, run.resumes),
		abilities: step_abilities(tools.given, sandbox_settings),
		inspection: {
			extensions: [tools.codemode, tools.capabilities],
			tools: tools.inspection,
		},
		planning: run_planning(
			run.time_zone,
			connections.services,
			tools.given,
			sandbox_settings,
		),
	});

	tools.registry.install(workflow.extension);
	tools.registry.install(workflow.generate_extension);
	tools.registry.install(workflow.step_extension);

	const storage = await openNodeSqliteStorage(
		join(scope.runs_dir, `${run_id}.sqlite`),
	);

	const harness = await Harness.open(
		storage,
		harness_options(
			run_id,
			model,
			tools,
			workflow.extension,
			planner,
		),
		scope.context,
	);

	harness_ref = harness;
	trace.follow(storage);
	held.save_usage = usage_saver(scope, harness, trace.save);

	return {
		run,
		settings,
		harness,
		trace,
		workflow_task: workflow.workflow_task,
		/** "agent" or "workflow", for the finishing message. */
		definition_kind: () => definition.kind,
	};
}

export type RunSetup = Awaited<ReturnType<typeof set_up_run>>;

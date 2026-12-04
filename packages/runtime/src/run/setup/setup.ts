import {
	Harness,
	type Extension,
	type HarnessOptions,
} from '@earendil-works/pi-durable';
import { models_for } from '@werkerai/connections';
import {
	factory_turn_room,
	list_sandbox_images,
	read_instance_settings,
	type InstanceSettings,
} from '@werkerai/db';
import type { InstanceSettingsView } from '@werkerai/domain';
import {
	offered_images,
	only_default_image,
	shaping_mode,
} from '@werkerai/rules';
import { creation_attachments } from '../../project/attachments.ts';
import {
	run_project_files,
	sandbox_note,
	with_project,
} from '../../project/project.ts';
import { sandbox_target } from '../../sandbox/host.ts';
import { run_image_reader } from '../../sandbox/images.ts';
import { no_sandbox, open_sandbox } from '../../sandbox/open.ts';
import { workflow_extension } from '../../workflow.ts';
import type { RunClaim } from '../claim.ts';
import { agent_fitter } from '../decisions/agent-fit.ts';
import { step_decider } from '../decisions/decide.ts';
import { saved_offerer } from '../decisions/saved-offers.ts';
import { run_storage } from '../durable/storage.ts';
import { answer_of, log } from '../events.ts';
import { creation_parts } from '../factory/factory.ts';
import { load_planner, type Planner } from '../factory/planner.ts';
import { run_room } from '../factory/room.ts';
import { run_starter_change } from '../factory/starter-change.ts';
import { usage_saver, type RunHeld } from '../finish.ts';
import type { RunScope } from '../scope.ts';
import { run_trace } from '../trace.ts';
import { run_batch } from './batch.ts';
import {
	load_connections,
	type RunConnections,
} from './connections.ts';
import { load_run, type RunModel } from './load.ts';
import { run_lookups } from './lookups.ts';
import { run_picked, started_now } from './picked.ts';
import { run_planning, step_abilities } from './planning.ts';
import {
	equipment_store,
	step_reports,
	workflow_store,
} from './stores.ts';
import { bind_tools, type RunTools } from './tools.ts';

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

/**
 * Whether the run gets a sandbox: proposing a change by asking runs
 * no commands.
 */
const has_shell = (
	run: RunModel['run'],
	connections: Pick<RunConnections, 'permits'>,
) => !run.starter_change && connections.permits('shell');

/**
 * Where a described run's shaping stands: only a stop of creation
 * itself carries it.
 */
const run_shaping = (run: RunModel['run']) =>
	started_now(
		run,
		run.pause?.index === -1 ? run.pause.shaping : undefined,
	);

/**
 * The run's sandbox and what the run is told about images: the
 * instance's settings when it has a sandbox (else null), the sandbox
 * itself, the images a plan may pick from, how to read the one this
 * run starts from, the files its project holds for a run that plans,
 * and whether to create the sandbox while the run plans.
 */
async function run_sandbox(
	scope: RunScope,
	model: RunModel,
	connections: RunConnections,
	settings: InstanceSettingsView,
) {
	const sandbox_settings: InstanceSettings | null =
		settings.sandbox_host && has_shell(model.run, connections)
			? settings
			: null;

	const target = sandbox_settings
		? await sandbox_target(scope.db, settings, scope.master_key)
		: null;

	const listed = settings.sandbox_host
		? await list_sandbox_images(scope.db)
		: [];

	// The images a plan may pick from, each with what a probe found.
	const images = offered_images(listed);

	// Which of them this run's sandbox starts from. A run that plans
	// its own work has no pick until it has planned, so its sandbox
	// reads the image on first use; every other run's is known now.
	const image = run_image_reader(scope, settings.sandbox_image);
	const unplanned = model.run.generate && !model.run.workflow;

	const opened = target
		? open_sandbox(
				scope,
				target,
				settings,
				model,
				connections,
				unplanned
					? { read: async () => (await image()).image }
					: { known: (await image()).image },
			)
		: no_sandbox;

	const project =
		sandbox_settings && unplanned
			? await run_project_files(scope)
			: [];

	// A run that plans and then builds at once (not one that asks the
	// person first) creates its sandbox while it plans, when no plan
	// could pick an image other than the default. Only the sandbox: the
	// project /work starts from depends on what the plan reuses.
	const warm_early =
		!!target &&
		unplanned &&
		shaping_mode(model.run.shape, run_shaping(model.run)) ===
			'start' &&
		only_default_image(listed, settings.sandbox_image);

	return {
		sandbox_settings,
		opened,
		images,
		image,
		project,
		warm_early,
	};
}

/** What step agents can do, as the run's generator is told. */
const made_abilities = (
	given: readonly string[],
	made: Awaited<ReturnType<typeof run_sandbox>>,
) =>
	step_abilities(
		given,
		made.sandbox_settings,
		made.images,
		made.project,
	);

/**
 * How a described run's creation plans, what it may look up and the
 * files sent with it: with the person while `runs.shape` is set and
 * they have not said to start, else at once. Nothing for a run that
 * creates no work. The planning model, where one is set, is the one
 * shown attached images.
 */
function shaping_parts(
	scope: RunScope,
	{
		run,
		planner,
	}: { run: RunModel['run']; planner: Planner | undefined },
	connections: RunConnections,
	{
		sandbox_settings,
	}: Pick<
		Awaited<ReturnType<typeof run_sandbox>>,
		'sandbox_settings'
	>,
) {
	if (!run.generate) return {};

	const shaping = run_shaping(run);

	return {
		shaped: { mode: shaping_mode(run.shape, shaping), shaping },
		lookups: run_lookups(scope, connections),
		saved_offers: saved_offerer(scope),
		attachments: creation_attachments(
			scope,
			planner ?? run,
			!!sandbox_settings,
		),
	};
}

/**
 * What a run that proposes a change by asking works on; undefined for
 * any other run. A factory member may be given one of the images.
 */
function team_parts(
	scope: RunScope,
	run: RunModel['run'],
	images: Parameters<typeof run_starter_change>[2],
) {
	return { starter: run_starter_change(scope, run, images) };
}

/** What the finishing message calls the run before anything is generated. */
function first_kind(run: RunModel['run']) {
	if (run.starter_change) return 'change by asking';

	return run.agent_id ? 'agent' : 'workflow';
}

/**
 * What a workflow reaches outside the run: the queue for a for_each
 * step's jobs, and classify@1 for decide questions and for which saved
 * agents the generator is shown.
 */
const step_calls = (scope: RunScope) => ({
	batch: run_batch(scope),
	decide: step_decider(scope),
	fit_agents: agent_fitter(scope),
});

/**
 * Gives `held` the run's sandbox, so a failure later in setup still
 * removes it, then creates it now when the run warms it early: its
 * first command creates it. A failure is left for the step's first
 * command to meet again.
 */
function hold_sandbox(
	held: RunHeld,
	sandbox: RunHeld['sandbox'],
	{ opened, warm_early }: Awaited<ReturnType<typeof run_sandbox>>,
) {
	held.sandbox = sandbox;

	// Not through the project: /work is filled on the step's first command.
	if (warm_early) opened.sandbox?.shell('true').catch(() => {});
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
	const { db, workspace_id, run_id } = scope;
	const model = await load_run(scope);
	const { run } = model;
	const planner = await load_planner(scope, run);
	const connections = await load_connections(scope);
	const settings = await read_instance_settings(db);

	const made = await run_sandbox(scope, model, connections, settings);
	const { sandbox_settings, images, image } = made;
	// The sandbox starts with the run's project in /work.
	const opened = with_project(scope, made.opened);

	hold_sandbox(held, opened.sandbox, made);
	claim.renews_with(opened.refresh_git_grants);
	const tools = await bind_tools(scope, connections, opened);
	const room = await factory_turn_room(db, workspace_id, run_id);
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
		...team_parts(scope, run, images),
		sandbox_note: sandbox_settings
			? async () => sandbox_note((await image()).note)
			: undefined,
		...creation_parts(scope, { run, planner }, tools.given, {
			settings,
			saved_as,
		}),
		...shaping_parts(scope, { run, planner }, connections, made),
		harness: () => harness_ref!,
		answer_of,
		log: (kind, text, data) => scope.events.record(kind, text, data),
		store: workflow_store(scope, saved_as),
		...step_calls(scope),
		equipment: equipment_store(scope),
		reports: step_reports(scope, opened.save_project, run.resumes),
		abilities: made_abilities(tools.given, made),
		inspection: {
			extensions: [tools.codemode, tools.capabilities],
			tools: tools.inspection,
		},
		planning: {
			...run_planning(
				run.time_zone,
				connections.services,
				tools.given,
				sandbox_settings,
				images,
			),
			picked: await run_picked(scope, run),
		},
	});

	tools.registry.install(workflow.extension);
	tools.registry.install(workflow.generate_extension);
	tools.registry.install(workflow.step_extension);

	const storage = await run_storage(scope);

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
	held.save_usage = usage_saver(scope, harness, trace.save, tools);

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

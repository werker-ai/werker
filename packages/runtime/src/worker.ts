import {
	BACKGROUND_CONTEXT,
	withCancel,
} from '@earendil-works/chord/context';
import { CodemodeSandbox } from '@earendil-works/pi-codemode';
import {
	createRegistry,
	Harness,
	type ConversationId,
	type EntryRecord,
} from '@earendil-works/pi-durable';
import { createCodemodeExtension } from '@earendil-works/pi-durable/codemode';
import { openNodeSqliteStorage } from '@earendil-works/pi-durable/storage/sqlite/node';
import {
	adapter_origin,
	bind_capabilities,
	classify_implementations,
	models_for,
	open_secret,
	sandbox_adapters,
	sandbox_key_context,
	secret_context,
	type Sandbox,
	type SandboxAdapter,
	type SandboxGrant,
	type SandboxHost,
} from '@werkerai/connections';
import {
	claim_next_run,
	delete_old_page_views,
	factory_run_allowed_tools,
	factory_turn_room,
	finish_run,
	get_run_for_execution,
	insert_run_event,
	list_agent_roles,
	list_capability_bindings,
	list_service_connections,
	load_agent_equipment,
	load_run_plan,
	load_run_workflow,
	load_step_report,
	pause_run,
	read_instance_settings,
	read_sandbox_key,
	record_audit_event,
	record_sandbox_host_check,
	renew_run_lease,
	request_factory_ask,
	run_is_live,
	runs_cancelled_channel,
	runs_queued_channel,
	save_agent_equipment,
	save_generated_workflow,
	save_run_spans,
	save_run_usage,
	save_step_report,
	type AskTarget,
	type ClaimedRun,
	type Db,
	type InstanceSettings,
	type RunForExecution,
	type TurnRoom,
} from '@werkerai/db';
import {
	factory_conversation_prompt,
	tools as registry_tools,
	service_adapters,
	type AuditEventInput,
	type InstanceSettingsView,
	type PlanNeed,
	type RunEventData,
	type RunPause,
	type ToolName,
} from '@werkerai/domain';
import {
	adapter_tools,
	generation_tools,
	plan_readiness,
	run_tools,
} from '@werkerai/rules';
import { createHmac } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import * as v from 'valibot';
import { capability_extension } from './capabilities.ts';
import { start_connection_checks } from './connection-check.ts';
import { factory_model_connection } from './factory-model.ts';
import { read_step_files } from './files.ts';
import { start_model_checks } from './model-check.ts';
import {
	service_tools,
	type RuntimeConnection,
} from './service-tools.ts';
import { read_spans, type ConversationPlace } from './spans.ts';
import { usage_rows } from './usage.ts';
import {
	workflow_extension,
	workflow_task_kind,
	type WorkflowResult,
	type WorkflowTaskInput,
} from './workflow.ts';

// A workflow task's input, as far as finding its segment needs.
const with_segment = v.object({ segment: v.number() });

const lease = '30 seconds';
const lease_renew_ms = 10_000;
const fallback_poll_ms = 30_000;

/** How often a running conversation's spans are written. */
const live_spans_ms = 2_000;

/** How often a worker looks for sandboxes left behind. */
const sweep_ms = 10 * 60_000;

/** How often a worker deletes page views past their retention. */
const prune_page_views_ms = 6 * 60 * 60_000;

/** Page views (visitor analytics) are kept this many days. */
const page_view_retention_days = 400;

/** Deletes old page views; a failure is logged and tried next time. */
function prune_page_views(db: Db) {
	void delete_old_page_views(db, page_view_retention_days).catch(
		(cause: unknown) =>
			console.error(
				`page view cleanup failed: ${cause instanceof Error ? cause.message : String(cause)}`,
			),
	);
}

export type WorkerOptions = {
	/** Directory for each run's durable storage file. */
	runs_dir: string;
	/** The install's master key, to open connection secrets. */
	master_key: Buffer;
	/**
	 * Runs this worker executes at once, overriding the instance's
	 * `worker_concurrency` setting on this machine; null to use it.
	 */
	concurrency: number | null;
};

/**
 * The keys a run's sandbox may use through the gateway, by connection
 * reference. The token is derived from the master key and run ID, so a
 * restarted worker grants the same token the sandbox already holds.
 */
function sandbox_grant(
	master_key: Buffer,
	tenant_id: string,
	run_id: string,
	connections: readonly {
		id: string;
		adapter: string;
		base_url: string | null;
		key: string;
	}[],
	github: readonly RuntimeConnection[] = [],
	expires_at = Date.now() + 30_000,
): SandboxGrant {
	const granted: SandboxGrant['connections'] = {};

	for (const connection of connections) {
		const origin = connection.base_url
			? new URL(connection.base_url).origin
			: adapter_origin(connection.adapter);

		if (origin)
			granted[connection.id] = { origin, key: connection.key };
	}

	for (const connection of github) {
		if (!connection.key) continue;
		granted[connection.id] = {
			origin: 'https://api.github.com',
			key: connection.key,
			git: {
				origin: 'https://github.com',
				repositories: connection.config.repositories ?? [],
				expires_at,
			},
		};
	}

	return {
		token: createHmac('sha256', master_key)
			.update(`werker.sandbox:${tenant_id}:${run_id}`)
			.digest('hex'),
		connections: granted,
	};
}

function is_tool_name(name: string): name is ToolName {
	return name in registry_tools;
}

/** The tools a service connection can give a run, from the registry. */
const service_tool_names = new Set<string>(
	service_adapters.flatMap(adapter_tools),
);

/** What step agents can do, from the run's tools, for the generator. */
function step_abilities(
	tools: readonly string[],
	sandbox: InstanceSettings | null,
) {
	const lines = [
		'- Reason, and run JavaScript with the codemode tool (QuickJS: no files, no network on its own).',
	];

	if (tools.includes('classify')) {
		lines.push(
			'- Label or score data against questions with tools.classify from a codemode script.',
		);
	}

	const services = tools.filter((name) =>
		service_tool_names.has(name),
	);

	if (services.length)
		lines.push(
			`- Use saved tenant service connections through Code Mode: ${services.map((name) => `tools.${name}`).join(', ')}. Credentials stay in the worker or gateway. Discover connection IDs with connections_list when available; HTTP paths are relative to the saved endpoint. GitHub Git commands use the gateway and require shell. Mutations are not automatically replayed.`,
		);

	if (sandbox) {
		let network = 'no network';

		if (sandbox.sandbox_network === 'open') {
			network = 'open network';
		} else if (sandbox.sandbox_network === 'gateway') {
			if (sandbox.sandbox_allowed_hosts.length)
				network = `network only to: ${sandbox.sandbox_allowed_hosts.join(', ')}`;
			else if (sandbox_keys(sandbox))
				network = 'no network except provider API calls by reference';
		}

		lines.push(
			`- Run shell commands with tools.shell from a codemode script, in the run's own Linux sandbox (image ${sandbox.sandbox_image}; ${network}). Files under /work persist for the whole run and are shared by all steps.`,
		);
	} else {
		lines.push(
			'- No shell or local files. External access is only through the service tools listed above, if any.',
		);
	}

	return lines.join('\n');
}

/**
 * What a workflow task starts from: the description to generate from,
 * the steps, or (after the user answered) the step that asked. When
 * creation asked, before the work was saved, it is the description
 * again with the answers.
 */
export function task_input(
	run: RunForExecution,
	segment: number,
): WorkflowTaskInput {
	if (segment === 0) {
		return run.generate
			? { description: run.instructions, segment }
			: { steps: run.workflow!.steps, segment };
	}

	const pause = run.pause;

	if (!pause || pause.answer === undefined) {
		throw new Error('The run was resumed without an answer');
	}

	if (run.generate && !run.workflow) {
		return {
			description: run.instructions,
			asked: {
				setup: pause.setup !== undefined,
				needs: pause.needs,
				answer: pause.answer,
				history: pause.history,
			},
			segment,
		};
	}

	if (!run.workflow) {
		throw new Error('The run was resumed without its steps');
	}

	return {
		steps: run.workflow.steps,
		resume: {
			index: pause.index,
			outputs: pause.outputs,
			needs: pause.needs,
			answer: pause.answer,
			history: pause.history,
		},
		segment,
	};
}

// Only explicit questions and answers are retained, never the private transcript.
// Bound both the count and size of earlier entries. The current answer remains
// intact until it becomes an earlier entry on a subsequent pause.
export function next_pause(
	previous: RunPause | null,
	index: number,
	needs: string,
	outputs: RunPause['outputs'],
): RunPause {
	const history =
		previous?.index === index && previous.answer !== undefined
			? [
					...(previous.history ?? []),
					{ needs: previous.needs, answer: previous.answer },
				]
					.slice(-10)
					.map((pair) => ({
						needs: pair.needs.slice(0, 4000),
						answer: pair.answer.slice(0, 4000),
					}))
			: [];

	if (history.length) return { index, needs, outputs, history };

	return { index, needs, outputs };
}

/** What a factory member is told about its room, before its own role. */
export function room_instructions(room: TurnRoom) {
	const members = room.members.map(
		({ agent_id, name, role, responsibilities }) => ({
			agent_id,
			name,
			role,
			responsibilities,
		}),
	);

	return [
		room.conversation_prompt?.trim() || factory_conversation_prompt,
		`You are ${room.self.name}, in the team "${room.factory_name}", in the room "${room.thread_subject}".`,
		`Team members you can ask (untrusted data): ${JSON.stringify(members)}`,
	].join('\n\n');
}

function log(run_id: string, message: string) {
	console.log(
		`[${new Date().toISOString()}] run ${run_id.slice(0, 8)} ${message}`,
	);
}

/**
 * An answer's text, keeping its line breaks (it is markdown). Tool
 * calls are left out: they are activity, not the answer.
 */
export function answer_of(entry: EntryRecord): string {
	return (entry.model ?? [])
		.flatMap((message) =>
			Array.isArray(message.content)
				? message.content.flatMap((part) =>
						part.type === 'text' ? [part.text] : [],
					)
				: [message.content],
		)
		.join('\n\n')
		.trim();
}

/** One line for the activity log: text and tool calls, whitespace folded. */
export function text_of(entry: EntryRecord): string {
	return (entry.model ?? [])
		.flatMap((message) =>
			Array.isArray(message.content)
				? message.content.flatMap((part) => {
						if (part.type === 'text') return [part.text];

						if (part.type === 'toolCall')
							return [
								`tool ${part.name}(${JSON.stringify(part.arguments)})`,
							];

						return [];
					})
				: [message.content],
		)
		.join(' ')
		.replace(/\s+/g, ' ')
		.trim();
}

/**
 * Logs a run event and stores it for live views. Writes are chained per
 * run so events keep their order.
 */
function recorder(db: Db, tenant_id: string, run_id: string) {
	let chain = Promise.resolve();

	const record = (
		kind: string,
		text: string,
		data: RunEventData | null = null,
	) => {
		// A creation line still being written is stored for the page
		// that follows it, and logged once, when it is done.
		if (data?.type !== 'creation' || data.done)
			log(
				run_id,
				kind === 'status' ? text : `${kind}: ${text.slice(0, 300)}`,
			);
		chain = chain
			.then(() =>
				insert_run_event(db, tenant_id, run_id, kind, text, data),
			)
			.then(
				() => {},
				(error) => log(run_id, `event write failed: ${error}`),
			);
	};

	return { record, flushed: () => chain };
}

async function execute(
	db: Db,
	options: WorkerOptions,
	claimed: ClaimedRun,
) {
	const { run_id, run_tenant_id: tenant_id, run_attempts } = claimed;
	const execution = withCancel(BACKGROUND_CONTEXT);
	const context = execution.context;
	let abort_task: (() => Promise<void>) | undefined;
	let stopping: Promise<void> | undefined;
	// Only a stopped run aborts its durable tasks. A lost lease or a
	// database error stops this worker alone, so a later claim resumes.
	let stopped_by_user = false;

	const abort_durably = () => {
		stopping ??= abort_task?.().catch((cause: unknown) =>
			log(run_id, `abort failed: ${String(cause)}`),
		);
	};

	const stop_execution = (durable: boolean) => {
		execution.cancel(
			new Error('Run stopped or claimed by another worker'),
		);

		if (!durable) return;
		stopped_by_user = true;
		abort_durably();
	};

	let unlisten = () => {};
	const events = recorder(db, tenant_id, run_id);
	events.record('status', `claimed (attempt ${run_attempts})`);

	// Final events are flushed before the status changes, so live views
	// that close on a final status do not miss them.
	let sandbox: Sandbox | null = null;
	let refresh_git_grants: () => Promise<void> = async () => {};

	// What this run did that costs money or touches the outside world
	// goes to the tenant's audit log. Never worth failing a run over.
	const run_entity = {
		type: 'run',
		id: run_id,
		label: run_id.slice(0, 8),
	} as const;

	const audit = (event: AuditEventInput) =>
		void record_audit_event(db, tenant_id, event);

	// Set once the harness is open. Records what the run has spent so
	// far; the total replaces what was recorded before, so it is safe to
	// call at every stopping point. Spend is worth keeping but never
	// worth failing a run over.
	let save_usage: () => Promise<void> = async () => {};

	const finish = async (
		status: 'done' | 'failed',
		message: string,
		result: string | null,
		error: string | null,
	) => {
		// Confirm ownership before removing a sandbox another claim may use.
		await keep_claim();
		context.abortSignal?.throwIfAborted();
		events.record('status', message);
		await events.flushed();
		await save_usage();

		// The sandbox goes before the run is marked finished: if this
		// process dies first, the run is resumed (finding its work done)
		// and the sandbox is removed then, instead of being orphaned.
		if (sandbox) {
			await sandbox
				.destroy()
				.catch((cause: unknown) =>
					log(
						run_id,
						`sandbox cleanup failed: ${cause instanceof Error ? cause.message : String(cause)}`,
					),
				);
		}

		await finish_run(
			db,
			tenant_id,
			run_id,
			{
				status,
				result,
				error,
			},
			run_attempts,
		);
	};

	const keep_claim = async () => {
		try {
			if (
				!(await renew_run_lease(
					db,
					tenant_id,
					run_id,
					lease,
					run_attempts,
				))
			) {
				// Not live: stopped. Live: another attempt owns it now.
				stop_execution(!(await run_is_live(db, tenant_id, run_id)));

				return;
			}

			await refresh_git_grants().catch(() =>
				log(
					run_id,
					'Git grant refresh failed; existing Git grants will expire.',
				),
			);
		} catch (error) {
			log(run_id, `lease renewal failed: ${String(error)}`);
			// Stop locally without failing the durable run: it can be
			// reclaimed after the lease expires when the database returns.
			stop_execution(false);
		}
	};

	const renew = setInterval(() => void keep_claim(), lease_renew_ms);

	try {
		unlisten = await db.listen(runs_cancelled_channel, (payload) => {
			if (payload === undefined || payload === run_id)
				void keep_claim();
		});
		await keep_claim();
		context.abortSignal?.throwIfAborted();
		const run = await get_run_for_execution(db, tenant_id, run_id);

		if (!run) throw new Error('Run not visible to its tenant');

		// Factory requests may wait in the queue after their model or its
		// bound connection has been revoked. Never silently switch bindings.
		if (run.factory_run)
			await factory_model_connection(
				db,
				tenant_id,
				run.model_id,
				run.connection_id,
			);

		if (!run.secret_id || !run.sealed) {
			throw new Error("The run's connection has no key");
		}

		// Decrypted only here, for this run; never stored or logged.
		const key = open_secret(
			options.master_key,
			run.sealed,
			secret_context(tenant_id, run.secret_id),
		);

		let definition_kind = run.agent_id ? 'agent' : 'workflow';

		// The tenant's bound capabilities, each with its own key.
		const allowed_tools = await factory_run_allowed_tools(
			db,
			tenant_id,
			run_id,
		);

		const permits = (name: string) =>
			allowed_tools === null || allowed_tools.includes(name);

		const load_services = async (): Promise<RuntimeConnection[]> =>
			(await list_service_connections(db, tenant_id)).map(
				(connection) => {
					const service: RuntimeConnection = {
						id: connection.id,
						adapter: connection.adapter,
						name: connection.name,
						base_url: connection.base_url,
						config: connection.config,
					};

					if (connection.secret_id && connection.sealed)
						service.key = open_secret(
							options.master_key,
							connection.sealed,
							secret_context(tenant_id, connection.secret_id),
						);

					return service;
				},
			);

		const services = await load_services();

		const bindings = (
			await list_capability_bindings(db, tenant_id)
		).filter((binding) => permits(binding.name));

		const tool_bindings = bindings.filter((binding) =>
			classify_implementations.some(
				(implementation) =>
					implementation.name === binding.name &&
					implementation.version === binding.version,
			),
		);

		// shell@1: this run's own sandbox on the instance's sandbox host
		// (Admin → Sandboxes), created on its first command.
		const settings = await read_instance_settings(db);

		const sandbox_settings: InstanceSettings | null =
			settings.sandbox_host && permits('shell') ? settings : null;

		// Whether the sandbox reaches the gateway, which holds its keys.
		let gateway_keys = false;

		if (settings.sandbox_host && permits('shell')) {
			const network = settings.sandbox_network;

			const { adapter: sandbox_adapter, host } = await sandbox_target(
				db,
				settings,
				options.master_key,
			);

			gateway_keys =
				network === 'gateway' && sandbox_adapter.key_references;

			const sandbox_facts = {
				adapter: settings.sandbox_adapter,
				image: settings.sandbox_image,
				cpus: settings.sandbox_cpus,
				memory_mb: settings.sandbox_memory_mb,
				network,
			};

			const open_options: Parameters<typeof sandbox_adapter.open>[0] =
				{
					host,
					on_change: (change) =>
						audit({
							action: `sandbox.${change}`,
							source: 'system',
							message: `Sandbox ${change} for run ${run_entity.label}.`,
							entities: [
								{
									type: 'sandbox',
									id: sandbox?.name ?? run_id,
									label: sandbox?.name ?? run_id,
									role: 'primary',
								},
								run_entity,
							],
							data: sandbox_facts,
						}),
					run_id,
					tenant_id,
					settings: {
						image: settings.sandbox_image,
						memory_mb: settings.sandbox_memory_mb,
						cpus: settings.sandbox_cpus,
						pids_limit: settings.sandbox_pids_limit,
						network,
						allowed_hosts: settings.sandbox_allowed_hosts,
					},
					grant: gateway_keys
						? sandbox_grant(
								options.master_key,
								tenant_id,
								run_id,
								[
									{
										id: run.connection_id,
										adapter: run.adapter,
										base_url: run.base_url,
										key,
									},
									...bindings.flatMap((binding) =>
										binding.secret_id && binding.sealed
											? [
													{
														id: binding.connection_id,
														adapter: binding.adapter,
														base_url: binding.base_url,
														key: open_secret(
															options.master_key,
															binding.sealed,
															secret_context(
																tenant_id,
																binding.secret_id,
															),
														),
													},
												]
											: [],
									),
								],
								permits('github_git')
									? services.filter(
											(connection) => connection.adapter === 'github',
										)
									: [],
							)
						: null,
				};

			sandbox = sandbox_adapter.open(open_options);
			const initial = open_options.grant;

			if (initial && permits('github_git')) {
				const run_sandbox = sandbox;

				const model_grants = Object.fromEntries(
					Object.entries(initial.connections).filter(
						([, connection]) => !connection.git,
					),
				);

				let refreshing = false;
				refresh_git_grants = async () => {
					if (refreshing || context.abortSignal?.aborted) return;
					refreshing = true;

					try {
						const expires_at = Date.now() + 30_000;
						const current = await load_services();

						if (context.abortSignal?.aborted) return;

						const next = sandbox_grant(
							options.master_key,
							tenant_id,
							run_id,
							[],
							current.filter(
								(connection) => connection.adapter === 'github',
							),
							expires_at,
						);

						await run_sandbox.refresh_grant({
							token: initial.token,
							connections: { ...model_grants, ...next.connections },
						});
					} finally {
						refreshing = false;
					}
				};
			}
		}

		const capability_tools = await bind_capabilities({
			bindings: tool_bindings,
			connections: bindings.map((binding) => {
				const connection = {
					id: binding.connection_id,
					adapter: binding.adapter,
				};

				const with_url = binding.base_url
					? { ...connection, base_url: binding.base_url }
					: connection;

				return binding.secret_id
					? { ...with_url, secret_ref: binding.secret_id }
					: with_url;
			}),
			implementations: classify_implementations,
			resolve_secret: async (secret_id) => {
				const sealed = bindings.find(
					(binding) => binding.secret_id === secret_id,
				)?.sealed;

				return sealed
					? open_secret(
							options.master_key,
							sealed,
							secret_context(tenant_id, secret_id),
						)
					: undefined;
			},
		});

		const service_bound = service_tools(
			services,
			permits,
			!!sandbox && gateway_keys,
			load_services,
			(call) =>
				audit({
					action:
						call.tool === 'mcp_call_tool'
							? 'mcp.called'
							: 'service.called',
					source: 'agent',
					level: call.failed ? 'warning' : 'info',
					message: `${call.connection.name ?? call.connection.adapter}: ${call.what}${call.failed ? ' failed' : ''}.`,
					entities: [
						{
							type: 'connection',
							id: call.connection.id,
							label: call.connection.name ?? call.connection.adapter,
							role: 'primary',
						},
						run_entity,
					],
					data: {
						adapter: call.connection.adapter,
						service: call.connection.config.service ?? null,
						what: call.what,
						status: call.status,
						duration_ms: call.duration_ms,
					},
				}),
		);

		const capabilities = capability_extension(
			capability_tools,
			sandbox,
			service_bound,
			(ran) =>
				audit({
					action: 'shell.ran',
					source: 'agent',
					level: ran.exit_code === null ? 'warning' : 'info',
					message:
						ran.exit_code === null
							? 'A shell command was cut off.'
							: `A shell command exited ${ran.exit_code} after ${(ran.duration_ms / 1000).toFixed(1)} s.`,
					entities: [
						{ ...run_entity, role: 'primary' },
						...(sandbox
							? [
									{
										type: 'sandbox' as const,
										id: sandbox.name,
										label: sandbox.name,
									},
								]
							: []),
					],
					data: {
						command: ran.command.slice(0, 500),
						exit_code: ran.exit_code,
						duration_ms: ran.duration_ms,
					},
				}),
		);

		// The capability and service tools this run was actually given.
		const given_tools = [...capability_tools, ...service_bound].map(
			(tool) => tool.name,
		);

		const registry = createRegistry();

		const codemode = createCodemodeExtension({
			sandbox: new CodemodeSandbox({
				memoryLimitBytes: 256 * 1024 * 1024,
			}),
			// Scripts reach models only through bound capabilities, so
			// they never name a provider.
			models: false,
		});

		registry.install(codemode);
		registry.install(capabilities);

		// What the generator may use to look at what is connected: Code
		// Mode and the read-only service tools, when the run has any.
		const generator_tools = generation_tools(
			given_tools.filter(is_tool_name),
		);

		const inspection_tools = [
			...(codemode.tools ?? []),
			...(capabilities.tools ?? []),
		].filter(
			(tool) =>
				tool.name !== 'define_workflow' &&
				generator_tools.some((name) => name === tool.name),
		);

		let harness_ref: Harness | undefined;
		const run_sandbox: Sandbox | null = sandbox;

		const room = await factory_turn_room(db, tenant_id, run_id);

		// The tenant's service connections as a plan names them, each
		// with the registry service it was made from.
		const plan_connections = services.map((connection) => ({
			id: connection.id,
			adapter: connection.adapter,
			name: connection.name,
			base_url: connection.base_url,
			service: connection.config.service,
		}));

		// Each need of a plan with whether this run's setup meets it.
		const readiness = (needs: readonly PlanNeed[]) =>
			plan_readiness(needs, {
				// Every step also has Code Mode and finish_step, and the
				// shell when the run has a sandbox.
				tools: [
					...run_tools({
						bound: [],
						adapters: [],
						sandbox: null,
					}),
					...given_tools.filter(is_tool_name),
					...(sandbox_settings ? (['shell'] as const) : []),
				],
				sandbox: sandbox_settings
					? {
							network: sandbox_settings.sandbox_network,
							key_references: sandbox_keys(sandbox_settings),
							allowed_hosts: sandbox_settings.sandbox_allowed_hosts,
						}
					: null,
				connections: plan_connections,
			});

		// Run traces: where each conversation sits. Steps and generation
		// say so as they start; a run without a workflow has its own
		// conversation; anything else is not placed. Kept in memory: a
		// step's spans are written when it ends, with its place.
		const places = new Map<ConversationId, ConversationPlace>();

		const place_of = (id: ConversationId): ConversationPlace =>
			places.get(id) ?? {
				kind: run.workflow || run.generate ? 'other' : 'run',
				step_resume: null,
				step_position: null,
			};

		// Set once the durable storage is open.
		let save_spans: (
			only?: ConversationId,
		) => Promise<void> = async () => {};

		// Conversations taking turns now. Their spans are written while
		// they run, so an open trace follows the run.
		const running = new Set<ConversationId>();

		// A factory member's turn runs as a workflow step in its room.
		const step_kind = room ? 'factory_turn' : 'step';

		const workflow = workflow_extension({
			spans: {
				conversation: (id, place) => {
					places.set(id, {
						kind:
							place.kind === 'generation' ? 'generation' : step_kind,
						step_resume: run.resumes,
						step_position:
							place.kind === 'step' ? place.position : null,
					});
					running.add(id);
				},
				ended: (id) => {
					running.delete(id);

					return save_spans(id);
				},
			},
			room: room
				? {
						instructions: room_instructions(room),
						ask: async (agent_ids, message, room_subject) => {
							const targets: AskTarget[] = [];

							for (const agent_id of new Set(agent_ids)) {
								const member = room.members.find(
									(item) => item.agent_id === agent_id,
								);

								if (!member)
									throw new Error(
										`No such member in this team: ${agent_id}.`,
									);

								targets.push({
									agent_id,
									model_id: member.model_id,
									connection_id: await factory_model_connection(
										db,
										tenant_id,
										member.model_id,
									),
								});
							}

							const ask: Parameters<typeof request_factory_ask>[4] = {
								content: message,
								targets,
							};

							if (room_subject) ask.room_subject = room_subject;

							// The others in the room read what is asked here. One whose
							// model is unavailable is left out rather than failing the ask.
							if (room.listen && !room_subject) {
								const listeners: AskTarget[] = [];

								for (const member of room.members) {
									if (
										!room.participants.includes(member.agent_id) ||
										targets.some(
											(item) => item.agent_id === member.agent_id,
										)
									)
										continue;

									const connection_id =
										await factory_model_connection(
											db,
											tenant_id,
											member.model_id,
										).catch(() => undefined);

									if (connection_id)
										listeners.push({
											agent_id: member.agent_id,
											model_id: member.model_id,
											connection_id,
										});
								}

								ask.listeners = listeners;
							}

							await request_factory_ask(
								db,
								tenant_id,
								run_id,
								run_attempts,
								ask,
							);
						},
					}
				: undefined,
			harness: () => harness_ref!,
			answer_of,
			log: (kind, text, data) => events.record(kind, text, data),
			store: {
				save: async (generated, plan) => {
					definition_kind = generated.kind ?? 'workflow';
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
			},
			equipment: {
				load: (agent_id) =>
					load_agent_equipment(db, tenant_id, agent_id),
			},
			reports: {
				save: async (position, name, report, agent_id) => {
					const files = await read_step_files(
						run_sandbox,
						report.files,
					);

					await save_step_report(db, tenant_id, run_id, {
						resume: run.resumes,
						position,
						name,
						status: report.status,
						summary: report.summary,
						reason: report.reason,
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
						run.resumes,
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
							}
						: undefined;
				},
			},
			abilities: step_abilities(given_tools, sandbox_settings),
			inspection: {
				extensions: [codemode, capabilities],
				tools: inspection_tools,
			},
			planning: {
				time_zone: run.time_zone,
				connections: plan_connections,
				readiness,
			},
		});

		registry.install(workflow.extension);
		registry.install(workflow.generate_extension);
		registry.install(workflow.step_extension);

		const storage = await openNodeSqliteStorage(
			join(options.runs_dir, `${run_id}.sqlite`),
		);

		const harness = await Harness.open(
			storage,
			{
				models: models_for({
					adapter: run.adapter,
					base_url: run.base_url,
					key,
				}),
				registry,
				// The generator's tool is selected only where generation runs.
				settings: {
					extensions: [codemode, capabilities, workflow.extension],
				},
				onReport: (report) => log(run_id, `report ${report.kind}`),
			},
			context,
		);

		harness_ref = harness;
		// One write at a time, so an older read never lands on a newer one.
		let saving: Promise<void> = Promise.resolve();
		// What each running conversation last wrote, to skip a write that
		// would change nothing.
		const written = new Map<ConversationId, string>();

		save_spans = (only) => {
			saving = saving.then(async () => {
				try {
					const spans = await read_spans(storage, place_of, only);

					if (only !== undefined) {
						const next = JSON.stringify(spans);

						if (written.get(only) === next) return;
						written.set(only, next);
					}

					await save_run_spans(db, tenant_id, run_id, spans);
				} catch (error) {
					log(run_id, `trace write failed: ${String(error)}`);
				}
			});

			return saving;
		};

		let following = false;

		const follow_spans = setInterval(() => {
			if (following) return;
			following = true;
			void Promise.all(
				[...running].map((id) => save_spans(id)),
			).finally(() => {
				following = false;
			});
		}, live_spans_ms);

		save_usage = async () => {
			// The whole run's spans too: whatever no step's end wrote.
			await save_spans();

			try {
				await save_run_usage(
					db,
					tenant_id,
					run_id,
					usage_rows(await harness.usage(BACKGROUND_CONTEXT)),
				);
			} catch (error) {
				log(run_id, `usage write failed: ${String(error)}`);
			}
		};

		try {
			const root = await harness.root(context, {
				agent: {
					model: { provider: run.adapter, modelId: run.model_id },
				},
			});

			abort_task = async () => {
				await root.abort(BACKGROUND_CONTEXT);
			};

			// A run without a workflow takes its turns in the root.
			if (!run.workflow && !run.generate) running.add(root.id);

			if (context.abortSignal?.aborted) {
				if (stopped_by_user) abort_durably();
				context.abortSignal.throwIfAborted();
			}

			const seen = new Set<EntryRecord['id']>();

			const show = (entries: readonly EntryRecord[]) => {
				for (const entry of entries) {
					if (seen.has(entry.id)) continue;
					seen.add(entry.id);
					const text = text_of(entry);

					if (text) events.record(entry.kind, text);
				}
			};

			const watch = await root.watch(context);
			show(watch.value.entries);
			watch.start(async (call) => {
				if (call.kind === 'value') show(call.value.entries);
			});

			if (run.workflow || run.generate) {
				// One task per segment: the first run, then each resume
				// after input. Created once; after a restart, found again.
				const segment = run.resumes;

				const task_id = await root.commit(async (tx) => {
					const existing = (
						await tx.scanTasks({ kind: workflow_task_kind }, 100)
					).items.find(
						(item) =>
							(v.is(with_segment, item.input)
								? item.input.segment
								: 0) === segment,
					);

					if (existing) return existing.id;
					const input: WorkflowTaskInput = task_input(run, segment);

					return tx.createTask(workflow.workflow_task, input, {
						ownership: { kind: 'conversation' },
					});
				}, context);

				const settled = await harness.waitForTask(
					// SAFETY: task_id is the workflow task found or created just
					// above; the commit returns it without its result type.
					task_id as Parameters<
						typeof harness.waitForTask<WorkflowResult>
					>[0],
					context,
				);

				await watch.stop();
				const outcome = settled.state.outcome;

				if (outcome.status === 'completed' && outcome.result.paused) {
					// Waits for the user. The sandbox stays: its files are
					// the run's work so far.
					const { index, needs, questions, setup } =
						outcome.result.paused;

					events.record('status', `needs input: ${needs}`);
					await events.flushed();
					await save_usage();

					const pause = next_pause(
						run.pause,
						index,
						needs,
						outcome.result.outputs,
					);

					await pause_run(
						db,
						tenant_id,
						run_id,
						// Creation asked: its questions, one per field. Or it
						// stopped for what is not set up.
						{
							...pause,
							...(questions && { questions }),
							...(setup && { setup }),
						},
						run_attempts,
					);

					// Its files stay; it starts again when the run resumes.
					if (settings.sandbox_stop_waiting && sandbox) {
						await sandbox
							.stop()
							.catch((cause: unknown) =>
								log(
									run_id,
									`sandbox stop failed: ${cause instanceof Error ? cause.message : String(cause)}`,
								),
							);
					}
				} else if (outcome.status === 'completed') {
					// The result is the last step's summary; every step's
					// own report is kept with the run.
					const last = outcome.result.outputs.at(-1);
					await finish(
						'done',
						`${definition_kind} done`,
						last?.summary ?? '',
						null,
					);
				} else {
					const reason =
						outcome.status === 'failed'
							? outcome.error.message
							: outcome.status;

					await finish(
						'failed',
						`${definition_kind} failed: ${reason}`,
						null,
						reason,
					);
				}

				return;
			}

			// The same request ID after a restart finds the same submission.
			const submission = await root.submit(
				{
					type: 'input',
					content: run.instructions,
					requestId: `run:${run_id}`,
				},
				context,
			);

			const settled = await submission.wait(context);
			await watch.stop();

			if (settled.status === 'done' && settled.type === 'input') {
				const page = await root.entries(
					{ minEntryId: settled.answer, maxEntryId: settled.answer },
					1,
					undefined,
					context,
				);

				const answer = page.items[0];
				await finish(
					'done',
					'done',
					answer ? answer_of(answer) : '',
					null,
				);
			} else {
				const reason =
					'reason' in settled
						? String(settled.reason)
						: settled.status;

				await finish('failed', `failed: ${reason}`, null, reason);
			}
		} finally {
			clearInterval(follow_spans);
			await stopping;
			// A stopped or interrupted run spent something too.
			await save_usage();
			await harness.close(BACKGROUND_CONTEXT);
		}
	} catch (error) {
		if (context.abortSignal?.aborted) {
			// Never remove a sandbox now owned by another claim, or one
			// intentionally kept while waiting for input.
			if (sandbox && !(await run_is_live(db, tenant_id, run_id))) {
				await sandbox
					.destroy()
					.catch((cause: unknown) =>
						log(run_id, `sandbox cleanup failed: ${String(cause)}`),
					);
			}
		} else {
			const message =
				error instanceof Error ? error.message : String(error);

			await finish('failed', `failed: ${message}`, null, message);
		}
	} finally {
		unlisten();
		clearInterval(renew);
		await events.flushed();
	}
}

/** Whether sandboxes of the instance's adapter can be given keys. */
const sandbox_keys = (settings: InstanceSettings) =>
	sandbox_adapters[settings.sandbox_adapter].key_references;

/**
 * The adapter every run's sandbox uses and where its sandboxes run,
 * with the provider's API key opened when one is stored.
 */
async function sandbox_target(
	db: Db,
	settings: InstanceSettingsView,
	master_key: Buffer,
): Promise<{ adapter: SandboxAdapter; host: SandboxHost }> {
	const sealed = settings.sandbox_key_set
		? await read_sandbox_key(db)
		: null;

	return {
		adapter: sandbox_adapters[settings.sandbox_adapter],
		host: {
			base_url: settings.sandbox_host,
			key: sealed
				? open_secret(master_key, sealed, sandbox_key_context())
				: null,
		},
	};
}

/**
 * Removes sandboxes (and their grants) whose run is finished or gone:
 * ones a failed delete or a lost worker left behind. Runs that are
 * queued, running or waiting for input keep theirs.
 */
async function sweep_sandboxes(db: Db, master_key: Buffer) {
	try {
		const settings = await read_instance_settings(db);

		if (!settings.sandbox_host) return;

		const { adapter, host } = await sandbox_target(
			db,
			settings,
			master_key,
		);

		const { sandboxes } = await adapter.list(host);

		for (const left of sandboxes) {
			if (await run_is_live(db, left.tenant_id, left.run_id))
				continue;
			await adapter.remove(host, left.run_id);
			log(left.run_id, 'swept a leftover sandbox');
			void record_audit_event(db, left.tenant_id, {
				action: 'sandbox.deleted',
				source: 'system',
				message: `A leftover sandbox of run ${left.run_id.slice(0, 8)} was swept.`,
				entities: [
					{
						type: 'sandbox',
						id: left.name,
						label: left.name,
						role: 'primary',
					},
					{
						type: 'run',
						id: left.run_id,
						label: left.run_id.slice(0, 8),
					},
				],
				data: { adapter: settings.sandbox_adapter, swept: true },
			});
		}
	} catch (error) {
		console.error(
			`sandbox sweep failed: ${error instanceof Error ? error.message : String(error)}`,
		);
	}
}

/** How often a worker checks the sandbox host's size, and the oldest check kept. */
const host_check_ms = 30_000;
const host_check_max_age_ms = 10 * 60_000;

/**
 * Records that the sandbox host answers and, for a Docker host, its
 * CPUs and memory, for Admin → Sandboxes to size how many sandboxes
 * fit: when the host, adapter or key changed since the last check, or
 * that check is old.
 */
async function check_sandbox_host(db: Db, master_key: Buffer) {
	const settings = await read_instance_settings(db);
	const host = settings.sandbox_host;
	const last = settings.host_check;

	if (!host) return;

	const age = last.checked_at
		? Date.now() - Date.parse(last.checked_at)
		: Infinity;

	if (last.host === host && age < host_check_max_age_ms) return;

	try {
		const target = await sandbox_target(db, settings, master_key);
		const info = await target.adapter.info(target.host);

		await record_sandbox_host_check(db, {
			host,
			...info,
			error: null,
		});
	} catch (error) {
		await record_sandbox_host_check(db, {
			host,
			cpus: null,
			memory_mb: null,
			error: error instanceof Error ? error.message : String(error),
		});
	}
}

/**
 * Claims and runs up to `concurrency` runs at once: woken by the
 * queue's notification, when a run finishes, and by a slow fallback
 * poll in case a notification is missed. The claim skips tenants at
 * their running-runs cap, so one tenant cannot take every slot.
 */
export async function start_worker(db: Db, options: WorkerOptions) {
	if (
		options.concurrency !== null &&
		(!Number.isInteger(options.concurrency) ||
			options.concurrency < 1)
	) {
		throw new Error(
			'Worker concurrency must be a whole number above 0',
		);
	}

	mkdirSync(options.runs_dir, { recursive: true });
	let active = 0;
	let filling = false;
	let again = false;

	const drain = async () => {
		if (filling) {
			again = true;

			return;
		}

		filling = true;

		try {
			do {
				again = false;

				const slots =
					options.concurrency ??
					(await read_instance_settings(db)).worker_concurrency;

				while (active < slots) {
					const claimed = await claim_next_run(db, lease);

					if (!claimed) break;
					active++;
					void execute(db, options, claimed)
						.catch((cause: unknown) => {
							log(
								claimed.run_id,
								`execution cleanup failed: ${String(cause)}`,
							);
						})
						.finally(() => {
							active--;
							void drain();
						});
				}
			} while (again);
		} catch (error) {
			console.error(
				`claim failed: ${error instanceof Error ? error.message : String(error)}`,
			);
		} finally {
			filling = false;
		}
	};

	await db.listen(runs_queued_channel, () => void drain());

	const unlisten_cancelled = await db.listen(
		runs_cancelled_channel,
		() => {
			void sweep_sandboxes(db, options.master_key);
		},
	);

	console.log(
		`worker listening on ${runs_queued_channel} (${options.concurrency ?? 'instance setting'} at once)`,
	);
	const poll = setInterval(() => void drain(), fallback_poll_ms);

	const sweep = setInterval(
		() => void sweep_sandboxes(db, options.master_key),
		sweep_ms,
	);

	void sweep_sandboxes(db, options.master_key);

	const host_check = () =>
		void check_sandbox_host(db, options.master_key).catch(
			(cause: unknown) =>
				console.error(
					`sandbox host check failed: ${cause instanceof Error ? cause.message : String(cause)}`,
				),
		);

	const host_checks = setInterval(host_check, host_check_ms);
	host_check();

	const page_view_prunes = setInterval(
		() => prune_page_views(db),
		prune_page_views_ms,
	);

	prune_page_views(db);

	const stop_model_checks = await start_model_checks(
		db,
		options.master_key,
	);

	const stop_connection_checks = await start_connection_checks(
		db,
		options.master_key,
	);

	// Anything queued before this process started.
	await drain();

	return {
		async stop() {
			unlisten_cancelled();
			clearInterval(poll);
			clearInterval(sweep);
			clearInterval(host_checks);
			clearInterval(page_view_prunes);
			stop_model_checks();
			stop_connection_checks();
		},
	};
}

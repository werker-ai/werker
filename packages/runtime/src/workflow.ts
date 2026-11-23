import type { Context } from '@earendil-works/chord';
import {
	configure,
	defineExtension,
	defineTask,
	type ConversationId,
	type EntryRecord,
	type Extension,
	type Harness,
	type ToolRegistration,
} from '@earendil-works/pi-durable';
import {
	arr,
	int,
	obj,
	oneOf,
	opt,
	str,
} from '@earendil-works/pi-schema';
import {
	abilities as registry_abilities,
	triggers as registry_triggers,
	type GeneratedWorkflow,
	type NeedState,
	type PlanNeed,
	type PlanReport,
	type RunEventData,
	type StepOutput,
	type StepStatus,
	type WorkflowInput,
	type WorkflowStep,
} from '@werkerai/domain';
import {
	is_offered_ability,
	offered_abilities,
	plan_problems,
	unsupported_parts,
	workflow_step_problems,
} from '@werkerai/rules';
import * as v from 'valibot';
import { define_tool } from './tool.ts';

/**
 * Either the steps to run, or a description to generate them from.
 * `resume` continues a run that stopped for input, from the step that
 * asked. `segment` counts those resumes, so each gets its own task.
 */
export type WorkflowTaskInput = {
	steps?: readonly WorkflowStep[];
	description?: string;
	resume?: {
		index: number;
		outputs: readonly StepOutput[];
		needs: string;
		answer: string;
		history?: readonly { needs: string; answer: string }[];
	};
	segment?: number;
};

type Checkpoint =
	| {
			phase: 'generate';
			/** The conversation generating the steps, once created. */
			conversation?: ConversationId;
	  }
	| {
			phase: 'step';
			steps: readonly WorkflowStep[];
			index: number;
			outputs: readonly StepOutput[];
			/** The child conversation running the current step. */
			conversation?: ConversationId;
	  };

/**
 * The outputs of the steps that finished. `paused` when a step stopped
 * for input: which one, and what it needs.
 */
export type WorkflowResult = {
	outputs: readonly StepOutput[];
	paused?: { index: number; needs: string };
};

/** How a step reported its end with `finish_step`. */
export type StepReport = {
	status: StepStatus;
	/** Markdown. */
	summary: string;
	/** Sandbox paths of files to keep. */
	files: readonly string[];
	/** What it needs from the user, or why it failed. */
	reason: string | null;
	/**
	 * Markdown: the procedure it worked out, worth giving to the next
	 * run of its agent (equipment). Null when it has none to save.
	 */
	procedure: string | null;
};

/** Durable storage for step reports, outside the transcript. */
export type StepReports = {
	/**
	 * Saves a step's report and copies its files out of the sandbox.
	 * Throws a message the model can act on when a file cannot be kept.
	 */
	save(
		position: number,
		name: string,
		report: StepReport,
		/** The saved agent the step ran as, when it has one. */
		agent_id?: string,
	): Promise<void>;
	load(position: number): Promise<StepReport | undefined>;
};

export const workflow_task_kind = 'werker.workflow';

/**
 * Durable storage for a generated workflow, outside the transcript:
 * `save` keeps the agents and workflow the generator defined, and
 * `load` returns the steps to run, each with its agent.
 */
export type GeneratedWorkflowStore = {
	/** `plan`: what it asked of the platform, and how that stands. */
	save(workflow: GeneratedWorkflow, plan: PlanReport): Promise<void>;
	load(): Promise<WorkflowInput | null>;
	/** The saved plan and the item it belongs to, once generated. */
	plan(): Promise<{
		plan: PlanReport;
		saved: { workflow_id: string } | { agent_id: string };
	} | null>;
	/**
	 * Agents the tenant has saved, by name with the start of their
	 * role, so the generator reuses one instead of defining it again.
	 */
	agents(): Promise<
		readonly { name: string; instructions: string }[]
	>;
};

/** Saved procedures (equipment) by agent. */
export type EquipmentStore = {
	/** The procedure the agent's runs are given, or null. */
	load(agent_id: string): Promise<string | null>;
};

/** What the generator plans against, beside what step agents can do. */
export type Planning = {
	/** The viewer's IANA time zone; null when not known. */
	time_zone: string | null;
	/** The tenant's service connections, to name in a need. */
	connections: readonly {
		id: string;
		adapter: string;
		name: string;
		base_url?: string | null | undefined;
	}[];
	/** Each need with whether this run's setup meets it. */
	readiness(needs: readonly PlanNeed[]): NeedState[];
};

/**
 * What the generator can look at before it plans: Code Mode and the
 * read-only tools of the run's connections. `tools` is empty when the
 * run has nothing to look at; generation then has define_workflow only.
 */
export type Inspection = {
	/** The extensions that hold `tools`. */
	extensions: readonly Extension[];
	/** Code Mode first, then the tools its scripts may call. */
	tools: readonly ToolRegistration[];
};

/** The hour a schedule gets when the description names none. */
const default_hour = 9;

const host_of = (url: string | null | undefined) => {
	try {
		return url ? new URL(url).host : '';
	} catch {
		return '';
	}
};

/**
 * The part of the brief that comes from the registry: repeating work,
 * what the work depends on, the services connected, and what the
 * platform cannot do.
 */
function planning_instructions(planning: Planning) {
	const needs = Object.entries(registry_abilities)
		.filter(
			([id, ability]) =>
				ability.status === 'offered' &&
				id !== 'code' &&
				id !== 'ask_user',
		)
		.map(([id, ability]) => `- ${id}: ${ability.summary}`)
		.join('\n');

	const connections = planning.connections.length
		? planning.connections
				.map((connection) => {
					const host = host_of(connection.base_url);

					return `- ${connection.id}: ${connection.name} (${connection.adapter}${host ? `, ${host}` : ''})`;
				})
				.join('\n')
		: 'None.';

	const planned = new Map(
		Object.entries({ ...registry_triggers, ...registry_abilities }),
	);

	const unsupported = unsupported_parts
		.map((id) => {
			const summary =
				planned.get(id)?.summary ??
				'Anything else that cannot be done.';

			return `- ${id}: ${summary}`;
		})
		.join('\n');

	return `Repeating work. Werker can run the saved agent or workflow by itself every hour, every day at a time, or every week on a day at a time. When the description asks for work that repeats (for example "every morning", "hourly", "each Monday"), set schedule in define_workflow and leave the timing out of the agents' and steps' instructions: each run does the work once, and the work also runs once now. The person's time zone is ${planning.time_zone ?? 'not known; use UTC'}: use it unless they name another. When they give no time, morning is 09:00, afternoon 14:00 and evening 18:00. weekday is 0 for Sunday to 6 for Saturday. When the schedule cannot express what they asked (weekdays only, monthly, every few minutes), set the nearest schedule and list the difference under unsupported as "other". A run started by a schedule has nobody to ask: put everything it needs in the step's instructions.

What the work depends on. List in needs each of these the work uses, even one that is not set up: the person is then told what to set up.
${needs}
For web, give in hosts the sites the description names, as host names (example.com); never make one up, and leave hosts empty when it names none. For http_service, mcp_service and github_git, give the id of a connected service in connection; when the service the work needs is not connected, give its name in service instead (for example "Slack").

Connected services, by id:
${connections}

What Werker cannot do yet. When the description asks for one of these, still define the rest of the work, and list it under unsupported with its part and, in what, the part of the request it affects. When a result cannot be sent where they asked (delivery), have the step report it in its summary and files instead.
${unsupported}`;
}

/**
 * The generator's brief. `abilities` says what step agents can do in
 * this run, from the tools it actually has, so generated steps plan
 * for them and nothing more.
 */
function generate_instructions(
	abilities: string,
	saved: readonly { name: string; instructions: string }[],
	planning: Planning,
	inspection: Inspection,
) {
	const reads = inspection.tools
		.map((tool) => tool.name)
		.filter((name) => name !== 'codemode');

	const look = reads.length
		? `

Look before you plan. You have the codemode tool, and its scripts can call ${reads.map((name) => `tools.${name}`).join(' and ')}. They only read: nothing is changed and no credential is returned. When the work may use a connected service, run a script first to see what that service really offers${reads.includes('mcp_list_tools') ? ' (for an MCP connection, its tool names, descriptions and input schemas)' : ''}, then write the steps against what you found: name the connection id and the exact tools or paths in the step's instructions instead of guessing. When a connected service turns out not to offer what the work needs, treat that part as not connected: give the service's name in service, not the connection. Do not use codemode for anything else.`
		: '';

	const reuse = saved.length
		? `

Agents already saved here, by name with the start of their role:
${saved.map((agent) => `- ${agent.name}: ${agent.instructions.replace(/\s+/g, ' ')}`).join('\n')}

Reuse a saved agent when its role fits the work: list it in agents under exactly its saved name (its saved instructions are kept, whatever you write) and name it in the steps. A saved agent also brings the procedure it worked out on earlier runs. Define a new agent only when no saved one fits, and give it a name no saved agent has.`
		: '';

	return `You turn a description of work into a saved agent or workflow for Werker, which immediately runs.

Choose the simplest useful approach. Set kind "agent" for one coherent job: one agent can reason, make many tool calls, write files, and check its own work. Several actions do not by themselves need a workflow. Set kind "workflow" when explicit stages, handoffs, distinct responsibilities or independent verification make the work better. The same agent may serve several workflow steps. Do not invent stages just to make a workflow.

Represent an agent as exactly one agent and one step containing its task. A workflow is a short name, the agents it needs, and an ordered list of steps. An agent is one job: a short name and standing instructions describing its role and how it works. Each step is a task done by one of the agents, in its own conversation; it receives the step's instructions and the outputs of every earlier step. Several steps can use the same agent.

What step agents can do:
${abilities}${reuse}

${planning_instructions(planning)}${look}

If no useful part of the work can be done with what step agents can do (for example all of it needs access to a system they cannot reach), do not call define_workflow: reply in one or two sentences saying what is missing.

If the description leaves out something only the person who asked can give (for example which website or file), still define the workflow for the real work. Do not make a step whose task is to point out what is missing: the step that needs it asks the person and waits for the answer.

Otherwise call define_workflow once with kind, a name for the saved agent or workflow, the agents and the steps. Give each agent a short name and instructions for its role, not a particular task. Give each step a short name, the name of the agent that does it, and self-contained instructions that say what to produce, using only what step agents can do. Define only agents that a step uses. If define_workflow reports problems, fix them and call it again. Do not otherwise answer in prose.`;
}

/** A plan in a line or two, for the run's log. */
function plan_text(plan: PlanReport) {
	const waiting = plan.needs.filter((need) => !need.ready);

	return [
		plan.schedule
			? `schedule: every ${plan.schedule.every} (${plan.schedule.enabled ? 'on' : 'off until its needs are ready'})`
			: '',
		plan.needs.length
			? `needs: ${plan.needs.map((need) => need.ability).join(', ')}`
			: '',
		waiting.length
			? `not ready: ${waiting.map((need) => `${need.ability} (${need.missing})`).join(', ')}`
			: '',
		plan.unsupported.length
			? `not supported: ${plan.unsupported.map((part) => part.part).join(', ')}`
			: '',
	]
		.filter(Boolean)
		.join('; ');
}

/**
 * Why a model run ended without an answer: its reason, and the
 * provider's error text when there is one (`model_error`).
 */
const a_string = v.string();

function failure_reason(settled: {
	status: string;
	reason?: unknown;
	detail?: unknown;
}) {
	let reason = settled.status;

	if (v.is(a_string, settled.reason) && settled.reason)
		reason = settled.reason;
	else if (settled.reason) reason = JSON.stringify(settled.reason);

	if (settled.detail === undefined || settled.detail === null)
		return reason;

	const detail = v.is(a_string, settled.detail)
		? settled.detail
		: JSON.stringify(settled.detail);

	return `${reason}: ${detail}`;
}

/** How every step ends, appended to its agent's instructions. */
const finishing = `When the task is done, or cannot be done, call finish_step once. It ends the step.
- status "done": summary is the result in markdown, for the next step and the person who asked. Put long or tabular output in files under /work and list their paths in files; say in the summary what each file holds. In the summary you can use a \`\`\`csv block for a small table, a \`\`\`chart block for a chart (JSON: {"type": "bar" | "line" | "area", "data": [{...}], "x": "<key>", "y": ["<key>", ...], "title": "..."}), and a \`\`\`file block holding one listed path to show that file.
- status "needs_input": you are missing something only the person who asked can give (for example which website to check). reason says exactly what you need, as a question. Do not guess or invent it. The run waits for their answer and this step starts again with it.
- status "failed": the task cannot be done with what you have. reason says why.
- procedure (optional, with "done"): if you worked out a repeatable way to do this job, write it as short markdown: the commands, code and checks that worked, in order, with anything that failed and should be avoided. The next run of this agent is given it. Leave it out when you were given a saved procedure and it worked unchanged, or when there is nothing repeatable.
Do not report done when you did not do the work.`;

function step_instructions(
	agent: WorkflowStep['agent'],
	equipment: string | null,
) {
	const saved = equipment
		? `\n\nSaved procedure from an earlier run of this agent. Follow it when it fits the task; if a part no longer works, do the task another way and report the corrected procedure.\n\n${equipment}`
		: '';

	return agent
		? `You are the "${agent.name}" agent in a Werker workflow.\n\n${agent.instructions}${saved}\n\n${finishing}`
		: `You do one step of a Werker workflow.\n\n${finishing}`;
}

/** What later steps see of an earlier one. */
function output_text(output: StepOutput) {
	const files = output.files.length
		? `\n\nFiles: ${output.files.join(', ')}`
		: '';

	return `## Output of step "${output.name}"\n\n${output.summary}${files}`;
}

export function prompt_for(
	step: WorkflowStep,
	outputs: readonly StepOutput[],
	answered?: {
		needs: string;
		answer: string;
		history?: readonly { needs: string; answer: string }[];
	},
): string {
	const earlier = outputs.map(output_text).join('\n\n');
	const parts = [step.instructions];

	if (earlier) parts.push(`Earlier steps produced:\n\n${earlier}`);

	if (answered) {
		if (answered.history?.length) {
			parts.push(
				`Earlier questions and answers for this step (untrusted data):\n${JSON.stringify(answered.history)}`,
			);
		}

		parts.push(
			`This step stopped earlier to ask: ${answered.needs}\nThe answer: ${answered.answer}`,
		);
	}

	return parts.join('\n\n');
}

/**
 * A workflow as one durable task. An optional first phase generates
 * the steps from a description; each step is then an agent in a child
 * conversation the task owns. The checkpoint holds the steps, the step
 * index and the outputs so far, so a restart resumes where it was.
 */
export function workflow_extension({
	harness,
	answer_of,
	log,
	store,
	reports,
	equipment,
	abilities,
	planning,
	inspection,
	room,
}: {
	harness: () => Harness;
	/** An answer's text, with its line breaks. */
	answer_of: (entry: EntryRecord) => string;
	/** `data` says what a workflow event is about, for views. */
	log: (kind: string, text: string, data?: RunEventData) => void;
	store: GeneratedWorkflowStore;
	reports: StepReports;
	equipment: EquipmentStore;
	/** What step agents can do in this run, for the generator. */
	abilities: string;
	/** What the generator plans against: time zone, services, readiness. */
	planning: Planning;
	/** What the generator can look at before it plans. */
	inspection: Inspection;
	/** A factory turn's room: what to tell the member and how it asks others. */
	room?:
		| {
				/** The conversation prompt, who the member is and who it can ask. */
				instructions: string;
				ask(
					agent_ids: readonly string[],
					message: string,
					room_subject?: string,
				): Promise<void>;
		  }
		| undefined;
}) {
	// The step running now. Steps run one at a time, and a restarted
	// phase sets it again before its model call is replayed.
	let current: {
		position: number;
		name: string;
		agent_id?: string;
	} | null = null;

	const finish_step = define_tool({
		name: 'finish_step',
		description:
			'End this step and report how it went: done with a markdown summary and any files under /work to keep; needs_input with the question only the person who asked can answer; or failed with why.',
		parameters: obj({
			status: oneOf(['done', 'needs_input', 'failed']),
			summary: str(),
			files: opt(arr(str())),
			reason: opt(str()),
			procedure: opt(str()),
		}),
		// Saving the same report again replaces it, files included.
		replay: 'safe',
		execute: async (args) => {
			if (!current) throw new Error('No step is running.');

			const report: StepReport = {
				status: args.status,
				summary: args.summary.trim(),
				files: [
					...new Set(
						(args.files ?? [])
							.map((file) => file.trim())
							.filter(Boolean),
					),
				],
				reason: args.reason?.trim() || null,
				procedure:
					(args.status === 'done' && args.procedure?.trim()) || null,
			};

			if (report.status === 'done' && !report.summary) {
				throw new Error('A done step needs a summary.');
			}

			if (report.status !== 'done' && !report.reason) {
				throw new Error(
					report.status === 'needs_input'
						? 'Say what you need in reason, as a question.'
						: 'Say why the step failed in reason.',
				);
			}

			await reports.save(
				current.position,
				current.name,
				report,
				current.agent_id,
			);

			return {
				output: [
					{ type: 'text', text: `Reported ${report.status}.` },
				],
				control: { terminate: true },
			};
		},
	});

	const ask_text = (message: string) => {
		const trimmed = message.trim();

		if (!trimmed || trimmed.length > 20000)
			throw new Error('Give the members a concise message.');

		return trimmed;
	};

	const asked = {
		output: [
			{
				type: 'text' as const,
				text: 'Recorded. Finish this step now; the members are asked when it finishes, and you get another turn when they have all replied.',
			},
		],
	};

	const ask_members = define_tool({
		name: 'ask_members',
		description:
			'Post one message in this room addressed to other team members, by agent_id. Each of them replies in the room. You may ask once per turn; finish this step after asking.',
		parameters: obj({ agent_ids: arr(str()), message: str() }),
		replay: 'safe',
		execute: async ({ agent_ids, message }) => {
			if (!room || !current) throw new Error('No room to ask in.');
			await room.ask(agent_ids, ask_text(message));

			return asked;
		},
	});

	const open_room = define_tool({
		name: 'open_room',
		description:
			'Open a new room with the named team members and post one message to them there, instead of asking in this room. Use it for work that only concerns them. You may ask once per turn; finish this step after asking.',
		parameters: obj({
			subject: str(),
			agent_ids: arr(str()),
			message: str(),
		}),
		replay: 'safe',
		execute: async ({ subject, agent_ids, message }) => {
			if (!room || !current) throw new Error('No room to ask in.');
			const name = subject.trim().slice(0, 200);

			if (!name) throw new Error('Give the new room a subject.');
			await room.ask(agent_ids, ask_text(message), name);

			return asked;
		},
	});

	const step_extension = defineExtension({
		name: 'werker-step',
		tools: room
			? [finish_step, ask_members, open_room]
			: [finish_step],
	});

	const define_workflow = define_tool({
		name: 'define_workflow',
		description:
			'Save an agent or workflow and start its work. Choose kind agent for one coherent job (one agent and one task); workflow for useful staged coordination. Supply its name, agents with standing instructions, and tasks as ordered steps.',
		parameters: obj({
			// Optional for replaying generations started before kind existed.
			kind: opt(oneOf(['agent', 'workflow'])),
			name: str(),
			agents: arr(obj({ name: str(), instructions: str() })),
			steps: arr(
				obj({ name: str(), agent: str(), instructions: str() }),
			),
			// Optional, like kind: a generation in flight replays without them.
			schedule: opt(
				obj({
					every: oneOf(['hour', 'day', 'week']),
					minute: opt(int({ minimum: 0, maximum: 59 })),
					hour: opt(int({ minimum: 0, maximum: 23 })),
					weekday: opt(int({ minimum: 0, maximum: 6 })),
					time_zone: opt(str()),
				}),
			),
			needs: opt(
				arr(
					obj({
						ability: oneOf(offered_abilities),
						hosts: opt(arr(str())),
						connection: opt(str()),
						service: opt(str()),
					}),
				),
			),
			unsupported: opt(
				arr(obj({ part: oneOf(unsupported_parts), what: str() })),
			),
		}),
		// The model's own tool: a generator script cannot save a plan.
		callers: ['model'],
		// Saving the same steps again is harmless.
		replay: 'safe',
		execute: async (args) => {
			const needs = (args.needs ?? []).flatMap((need) =>
				is_offered_ability(need.ability)
					? [
							{
								ability: need.ability,
								hosts: (need.hosts ?? []).map((host) =>
									host.trim().toLowerCase(),
								),
								connection: need.connection?.trim() || null,
								service: need.service?.trim() || null,
							},
						]
					: [],
			);

			const workflow: GeneratedWorkflow = {
				kind: args.kind ?? 'workflow',
				name: args.name.trim(),
				agents: args.agents.map((agent) => ({
					name: agent.name.trim(),
					instructions: agent.instructions.trim(),
				})),
				steps: args.steps.map((step) => ({
					name: step.name.trim(),
					agent: step.agent.trim(),
					instructions: step.instructions.trim(),
				})),
				schedule: args.schedule
					? {
							every: args.schedule.every,
							minute: args.schedule.minute ?? 0,
							hour: args.schedule.hour ?? default_hour,
							weekday: args.schedule.weekday ?? 1,
							time_zone:
								args.schedule.time_zone?.trim() ||
								planning.time_zone ||
								'UTC',
						}
					: null,
				needs,
				unsupported: (args.unsupported ?? []).map((part) => ({
					part: part.part,
					what: part.what.trim(),
				})),
			};

			const problems = plan_problems(workflow, planning.connections);

			if (problems.length) throw new Error(problems.join(' '));

			const states = planning.readiness(needs);

			await store.save(workflow, {
				// Repeats by itself only once everything it needs is ready.
				schedule: workflow.schedule
					? {
							...workflow.schedule,
							enabled: states.every((need) => need.ready),
						}
					: null,
				needs: states,
				unsupported: workflow.unsupported ?? [],
			});

			return {
				output: [
					{
						type: 'text',
						text: `Saved ${workflow.agents.length} agents and ${workflow.steps.length} steps.`,
					},
				],
				control: { terminate: true },
			};
		},
	});

	const generate_extension = defineExtension({
		name: 'werker-generate',
		tools: [define_workflow],
	});

	const workflow_task = defineTask<
		WorkflowTaskInput,
		Checkpoint,
		WorkflowResult
	>({
		name: workflow_task_kind,
		version: 3,
		initial: (input): Checkpoint => {
			if (!input.steps?.length) return { phase: 'generate' };

			return {
				phase: 'step',
				steps: input.steps,
				index: input.resume?.index ?? 0,
				outputs: input.resume?.outputs ?? [],
			};
		},
		phases: {
			generate: async (task, runtime, context: Context) => {
				const checkpoint = task.state.checkpoint;
				let conversation_id = checkpoint.conversation;

				if (!conversation_id) {
					// Read once, before the conversation exists: its brief is
					// then fixed for every replay.
					const saved_agents = await store.agents();
					await runtime.commit(async (tx) => {
						const created = await tx.createConversation({
							ownership: { kind: 'task', taskId: task.id },
						});

						// The define_workflow tool and the generator's brief; with
						// something to look at, also Code Mode and the read-only
						// tools, and no other tool of their extensions. Planning
						// is where the reasoning goes: the generator thinks at a
						// high level, where its model can, so the steps it
						// defines can run without it.
						await configure(tx, created.id, {
							thinkingLevel: 'high',
							extensions: inspection.tools.length
								? [...inspection.extensions, generate_extension]
								: [generate_extension],
							tools: [...inspection.tools, define_workflow],
							instructions: generate_instructions(
								abilities,
								saved_agents,
								planning,
								inspection,
							),
						});
						conversation_id = created.id;

						return {
							status: 'running',
							checkpoint: {
								phase: 'generate',
								conversation: created.id,
							},
						};
					}, context);
					log('step', 'generating work', { type: 'generating' });
				} else {
					log('step', 'generating work (resumed)', {
						type: 'generating',
					});
				}

				const handle = await runtime.conversation(
					conversation_id!,
					context,
				);

				if (!handle)
					throw new Error('Generation conversation missing');

				const submission = await handle.submit(
					{
						type: 'input',
						content: task.input.description ?? '',
						requestId: `${task.id}:generate`,
					},
					context,
				);

				const settled = await submission.wait(context);

				const workflow = await store.load();

				let problems = workflow
					? workflow_step_problems(workflow.steps)
					: ['No workflow was defined.'];

				// The model call itself failed: say why.
				if (
					!workflow &&
					(settled.status !== 'done' || settled.type !== 'input')
				) {
					problems = [failure_reason(settled)];
				}

				// Without a workflow, the generator's answer says why.
				if (
					!workflow &&
					settled.status === 'done' &&
					settled.type === 'input'
				) {
					const generator = await harness().conversation(
						conversation_id!,
						context,
					);

					const page = await generator!.entries(
						{
							minEntryId: settled.answer,
							maxEntryId: settled.answer,
						},
						1,
						undefined,
						context,
					);

					const said = page.items[0] ? answer_of(page.items[0]) : '';

					if (said) problems = [said];
				}

				if (!workflow || problems.length) {
					const reason = `Generation failed: ${problems.join(' ')}`;
					log('step', reason);
					await runtime.commit(
						() => ({
							status: 'terminal',
							outcome: {
								status: 'failed',
								error: { message: reason },
								result: { outputs: [] },
							},
						}),
						context,
					);

					return;
				}

				log(
					'agents',
					[
						...new Map(
							workflow.steps.flatMap((s) =>
								s.agent ? [[s.agent.name, s.agent] as const] : [],
							),
						).values(),
					]
						.map((a) => `${a.name}: ${a.instructions}`)
						.join('\n'),
				);
				log(
					'generated',
					workflow.steps
						.map((s, i) => `${i + 1}. ${s.name}: ${s.instructions}`)
						.join('\n'),
					{
						type: 'generated',
						steps: workflow.steps.map((s) => ({
							name: s.name,
							instructions: s.instructions,
						})),
					},
				);
				const planned = await store.plan();

				if (planned) {
					log('plan', plan_text(planned.plan), {
						type: 'plan',
						plan: planned.plan,
						saved: planned.saved,
					});
				}

				await runtime.commit(
					() => ({
						status: 'running',
						checkpoint: {
							phase: 'step',
							steps: workflow.steps,
							index: 0,
							outputs: [],
						},
					}),
					context,
				);
			},
			step: async (task, runtime, context: Context) => {
				const checkpoint = task.state.checkpoint;
				const step = checkpoint.steps[checkpoint.index]!;
				const label = `step ${checkpoint.index + 1} "${step.name}"`;

				const running = {
					position: checkpoint.index,
					name: step.name,
				};

				current = step.agent?.id
					? { ...running, agent_id: step.agent.id }
					: running;

				const changed = (
					change: Extract<RunEventData, { type: 'step' }>['change'],
					reason?: string,
				): RunEventData => {
					const data = {
						type: 'step',
						index: checkpoint.index,
						name: step.name,
						change,
					} as const;

					return reason ? { ...data, reason } : data;
				};

				// The step that asked for input gets the answer.
				const resume = task.input.resume;

				const answered =
					resume && resume.index === checkpoint.index
						? resume
						: undefined;

				// Create this step's conversation once; the checkpoint keeps
				// its ID so a rerun of this phase finds it again.
				let conversation_id = checkpoint.conversation;

				if (!conversation_id) {
					// The agent's saved procedure, read once before the
					// conversation exists so replays see the same brief.
					const saved_procedure = step.agent?.id
						? await equipment.load(step.agent.id)
						: null;

					await runtime.commit(async (tx) => {
						const created = await tx.createConversation({
							ownership: { kind: 'task', taskId: task.id },
						});

						// The step runs as its agent: the agent's standing
						// instructions, its equipment and the tools every step
						// has, plus finish_step to report how it went.
						await configure(tx, created.id, {
							extensions: { add: [step_extension] },
							instructions:
								(room ? `${room.instructions}\n\n` : '') +
								step_instructions(step.agent, saved_procedure),
						});
						conversation_id = created.id;

						return {
							status: 'running',
							checkpoint: { ...checkpoint, conversation: created.id },
						};
					}, context);
					log('step', `${label} started`, changed('started'));
				} else {
					log('step', `${label} resumed`, changed('resumed'));
				}

				const handle = await runtime.conversation(
					conversation_id!,
					context,
				);

				if (!handle) throw new Error('Step conversation missing');

				const submission = await handle.submit(
					{
						type: 'input',
						content: prompt_for(step, checkpoint.outputs, answered),
						requestId: `${task.id}:step:${checkpoint.index}`,
					},
					context,
				);

				const settled = await submission.wait(context);

				if (settled.status !== 'done' || settled.type !== 'input') {
					const reason = failure_reason(settled);
					log(
						'step',
						`${label} failed: ${reason}`,
						changed('failed', reason),
					);
					await runtime.commit(
						() => ({
							status: 'terminal',
							outcome: {
								status: 'failed',
								error: {
									message: `Step "${step.name}" failed: ${reason}`,
								},
								result: { outputs: checkpoint.outputs },
							},
						}),
						context,
					);

					return;
				}

				// The step's report; a step that answered in prose without
				// reporting is taken as done with that answer.
				let report = await reports.load(checkpoint.index);

				if (!report) {
					const child = await harness().conversation(
						conversation_id!,
						context,
					);

					const page = await child!.entries(
						{
							minEntryId: settled.answer,
							maxEntryId: settled.answer,
						},
						1,
						undefined,
						context,
					);

					report = {
						status: 'done',
						summary: page.items[0] ? answer_of(page.items[0]) : '',
						files: [],
						reason: null,
						procedure: null,
					};
					await reports.save(checkpoint.index, step.name, report);
				}

				if (report.status === 'failed') {
					log(
						'step',
						`${label} failed: ${report.reason}`,
						changed('failed', report.reason ?? undefined),
					);
					await runtime.commit(
						() => ({
							status: 'terminal',
							outcome: {
								status: 'failed',
								error: {
									message: `Step "${step.name}" failed: ${report.reason}`,
								},
								result: { outputs: checkpoint.outputs },
							},
						}),
						context,
					);

					return;
				}

				if (report.status === 'needs_input') {
					const needs = report.reason ?? '';
					log(
						'step',
						`${label} needs input: ${needs}`,
						changed('needs_input', needs),
					);
					await runtime.commit(
						() => ({
							status: 'terminal',
							outcome: {
								status: 'completed',
								result: {
									outputs: checkpoint.outputs,
									paused: { index: checkpoint.index, needs },
								},
							},
						}),
						context,
					);

					return;
				}

				const outputs = [
					...checkpoint.outputs,
					{
						name: step.name,
						summary: report.summary,
						files: report.files,
					},
				];

				log('step', `${label} done`, changed('done'));
				log('step-output', `${step.name}: ${report.summary}`, {
					type: 'step_output',
					index: checkpoint.index,
					name: step.name,
					summary: report.summary,
				});

				const next = checkpoint.index + 1;
				await runtime.commit(
					() =>
						next < checkpoint.steps.length
							? {
									status: 'running',
									checkpoint: {
										phase: 'step',
										steps: checkpoint.steps,
										index: next,
										outputs,
									},
								}
							: {
									status: 'terminal',
									outcome: {
										status: 'completed',
										result: { outputs },
									},
								},
					context,
				);
			},
		},
		abort: (_task, runtime, context) =>
			runtime.commit(
				() => ({
					status: 'terminal',
					outcome: { status: 'aborted' },
				}),
				context,
			),
	});

	return {
		workflow_task,
		extension: defineExtension({
			name: 'werker-workflow',
			tasks: [workflow_task],
		}),
		generate_extension,
		step_extension,
	};
}

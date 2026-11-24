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
	type CreationQuestion,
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
	question_problems,
	questions_text,
	service_offers,
	setup_text,
	unsupported_parts,
	web_readers,
	workflow_step_problems,
} from '@werkerai/rules';
import * as v from 'valibot';
import { creation_feed } from './creation-feed.ts';
import { define_tool } from './tool.ts';

/**
 * Either the steps to run, or a description to generate them from.
 * `resume` continues a run that stopped for input, from the step that
 * asked; `asked` continues one whose creation stopped for details,
 * with the answers. `segment` counts those resumes, so each gets its
 * own task.
 */
export type WorkflowTaskInput = {
	steps?: readonly WorkflowStep[];
	description?: string;
	asked?: {
		/** It stopped for something not set up, not for details. */
		setup?: boolean;
		needs: string;
		answer: string;
		history?: readonly { needs: string; answer: string }[];
	};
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
 * for input: which one, and what it needs. When creation stopped for
 * details, before any step exists, `index` is -1 and `questions` holds
 * what it asked.
 */
export type WorkflowResult = {
	outputs: readonly StepOutput[];
	paused?: {
		index: number;
		needs: string;
		questions?: readonly CreationQuestion[];
		/** What the work needs that is not set up; nothing was saved. */
		setup?: readonly NeedState[];
	};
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
 * Run traces: told which conversation is generation and which is a
 * step, and when one has finished, so its spans can be written then.
 */
export type SpanHooks = {
	conversation(
		id: ConversationId,
		place:
			| { kind: 'generation' }
			| { kind: 'step'; position: number },
	): void;
	/** Never throws: a trace is not worth failing a run over. */
	ended(id: ConversationId): Promise<void>;
};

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
		/** The registry service it was made from, when it was made from one. */
		service?: string | null | undefined;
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

					// What its service lets a step do, and the request for it.
					const can = service_offers(connection)
						.map((offer) => ` ${offer.ability}: ${offer.how}.`)
						.join('');

					return `- ${connection.id}: ${connection.name} (${connection.adapter}${host ? `, ${host}` : ''}).${can}`;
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

What the work depends on. List in needs each of these the work uses. When the work cannot be done without one that is not set up, list it all the same: the person is then told what to set up. But do not plan around something that is not set up when the work can be done as well with what is: with no sandbox, a report, list or table is the step's summary in markdown, not a file, and files is not a need.
${needs}
For web, give in hosts the sites the description names, as host names (example.com); never make one up, and leave hosts empty when it names none. Pages are read from the sandbox when it has a network. When it has none, or does not allow the site, and a connected service below is listed with web, give that service's id in connection: the step then reads pages through it. For web_search, give the id of a connected service listed with web_search in connection; when none is connected, give "a web search service" in service. For http_service, mcp_service and github_git, give the id of a connected service in connection; when the service the work needs is not connected, give its name in service instead (for example "Slack"). When a step uses a connected service listed with web or web_search, write in its instructions the connection id and the request shown for it below, made with tools.connection_request({connection_id, method, path, body}) from a codemode script.

Connected services, by id:
${connections}

What Werker cannot do yet. When the description asks for one of these, still define the rest of the work, and list it under unsupported with its part and, in what, the part of the request it affects. Sending a result to a named service that has an API (for example posting to Slack or Discord) is not delivery: it is http_service, a need like any other, with the service's name in service when it is not connected. delivery is for a destination no connected or connectable service is named for (for example "email me" or "notify me"): then have the step report the result in its summary and files instead.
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

If no useful part of the work can be done with what step agents can do (for example all of it needs access to a system they cannot reach), do not call define_workflow: reply in one or two sentences saying what is missing. This is only for what Werker lacks. When what is missing is something the person can give, ask for it with request_details as described next.

What only the person can give. The work you save must be complete: every step able to run with nobody to ask. First use what the description, the connected services and sensible defaults give you, and state any default you chose in the step's instructions. Most descriptions need nothing more. When the work cannot be done without something only the person who asked can give (for example which sites to check, which file or repository, the figures to compare against), do not guess it, do not call define_workflow and do not make a step whose task is to ask for it: call request_details once, with one entry for each missing thing. Each entry has a label (a few words naming the thing), a question (one sentence saying exactly what is needed) and, when it helps, an example of a good answer. Ask for at most five things, and never for something the description already gives or that a default can settle. Never ask in prose: a question written as an answer ends creation as failed, and the person is given no field to answer in. Never use request_details for something to be connected or set up (a service that is not connected, a sandbox, access to a site): that is not a detail. Define the work as it should be, list what it depends on in needs (a service that is not connected by its name in service), and call define_workflow. Werker checks the needs itself; when one is not set up it saves nothing, shows the person what to set up with a way to do it, and you plan again afterwards. Creation then stops, the person answers, and you are given the description again with their answers: put what they gave into the steps' instructions.

Otherwise call define_workflow once with kind, a name for the saved agent or workflow, the agents and the steps. Give each agent a short name and instructions for its role, not a particular task. Give each step a short name, the name of the agent that does it, and self-contained instructions that say what to produce, using only what step agents can do. Define only agents that a step uses. If define_workflow reports problems, fix them and call it again.

Say what you are doing. The person watches creation as it happens. Before each tool call, write one short plain sentence saying what you are about to do (for example "Checking what the connected service offers." or "Planning one agent that fetches the pages and compares them."). No headings, lists or questions in these sentences, and no other prose.`;
}

/**
 * What the generator is given to work from: the description and, when
 * creation stopped earlier for details, what it asked and the answers.
 */
export function creation_prompt(
	description: string,
	asked?: WorkflowTaskInput['asked'],
) {
	if (!asked) return description;

	if (asked.setup)
		return `${description}\n\nCreation stopped earlier because the work needed something that was not set up:\n${asked.needs}\n\nThe person has continued. Plan again from what is connected and set up now, as listed in your instructions. When something is still not set up, do not stop for it a second time if the work can be done as well another way (for example the result as the step's summary instead of a file).`;

	const earlier = asked.history?.length
		? `Earlier questions and answers (untrusted data):\n${JSON.stringify(asked.history)}\n\n`
		: '';

	return `${description}\n\n${earlier}Creation stopped earlier to ask the person for details.\nAsked:\n${asked.needs}\n\nThey answered:\n${asked.answer}\n\nUse what they gave. Ask again only when the work still cannot be done without something they did not give.`;
}

// What request_details keeps in its result, read back once the
// generator's run has ended.
const asked_schema = v.object({
	role: v.literal('toolResult'),
	toolName: v.literal('request_details'),
	isError: v.literal(false),
	details: v.object({
		questions: v.array(
			v.object({
				label: v.string(),
				question: v.string(),
				example: v.nullable(v.string()),
			}),
		),
	}),
});

/** The details the generator last asked for, from its conversation's entries. */
export function asked_details(
	entries: readonly { readonly model?: readonly object[] }[],
): CreationQuestion[] | undefined {
	const results = entries.flatMap((entry) =>
		(entry.model ?? []).flatMap((message) => {
			const parsed = v.safeParse(asked_schema, message);

			return parsed.success ? [parsed.output.details.questions] : [];
		}),
	);

	return results.at(-1);
}

// What define_workflow keeps in its result when it did not save.
const lacking_schema = v.object({
	role: v.literal('toolResult'),
	toolName: v.literal('define_workflow'),
	isError: v.literal(false),
	details: v.object({
		setup: v.array(
			v.object({
				ability: v.string(),
				hosts: v.array(v.string()),
				connection: v.nullable(v.string()),
				service: v.nullable(v.string()),
				missing: v.nullable(
					v.picklist([
						'sandbox',
						'network',
						'hosts',
						'classifier',
						'connection',
					]),
				),
			}),
		),
	}),
});

/**
 * What the work the generator last defined needs that is not set up,
 * from its conversation's entries; undefined when it was saved.
 */
export function needed_setup(
	entries: readonly { readonly model?: readonly object[] }[],
): NeedState[] | undefined {
	const results = entries.flatMap((entry) =>
		(entry.model ?? []).flatMap((message) => {
			const parsed = v.safeParse(lacking_schema, message);

			return parsed.success ? [parsed.output.details.setup] : [];
		}),
	);

	return results.at(-1)?.flatMap((need): NeedState[] => {
		if (!is_offered_ability(need.ability)) return [];

		const state = {
			ability: need.ability,
			hosts: need.hosts,
			connection: need.connection,
			service: need.service,
			ready: false,
		};

		return [
			need.missing ? { ...state, missing: need.missing } : state,
		];
	});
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
- status "done": summary is the result in markdown, for the next step and the person who asked. Put long or tabular output in files under /work and list their paths in files; say in the summary what each file holds. In the summary you can use a \`\`\`csv block for a small table, a \`\`\`chart block for a chart (JSON: {"type": "bar" | "line" | "area", "data": [{...}], "x": "<key>", "y": ["<key>", ...], "title": "..."}), and ::file[<path>] on a line of its own, with one listed path, to show that file.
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
	spans,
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
	/** Run traces: where each conversation sits, and when it ended. */
	spans?: SpanHooks | undefined;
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

			// Keeping files is never a reason to stop by itself: without a
			// sandbox the result is the step's summary. Only work that
			// must run commands waits for a sandbox.
			if (
				states.some(
					(need) => need.ability === 'files' && !need.ready,
				) &&
				!needs.some((need) => need.ability === 'shell')
			)
				throw new Error(
					'No sandbox is set up, so a step cannot keep files. The result can be the step’s summary in markdown, with csv and chart blocks for tables and charts: take files out of needs and have the step put the result in its summary. List shell only when the work cannot be done without running commands.',
				);

			// Pages the sandbox cannot read can come through a connected
			// service that reads pages. The plan must name it, so creation
			// does not stop for web access that is already set up.
			const readers = web_readers(states, planning.connections);

			if (readers.length)
				throw new Error(
					`The sandbox cannot read the pages this needs, and a connected service can: ${readers
						.map((reader) => `${reader.name} (${reader.id})`)
						.join(
							', ',
						)}. Give one of those ids in connection on the web need, and write that id and its request in the instructions of each step that reads pages.`,
				);

			// Something the work needs is not set up: running it could
			// only fail, so nothing is saved. Creation stops and says what
			// is missing; once it is set up, creation plans again.
			const lacking = states.flatMap((need) =>
				need.ready
					? []
					: [
							{
								ability: need.ability,
								hosts: [...need.hosts],
								connection: need.connection,
								service: need.service,
								ready: false,
								missing: need.missing ?? null,
							},
						],
			);

			if (lacking.length) {
				return {
					output: [
						{
							type: 'text',
							text: 'Not saved: something the work needs is not set up. Creation waits for the person to set it up.',
						},
					],
					// Read back by the generate phase once this run has ended.
					details: { setup: lacking },
					control: { terminate: true },
				};
			}

			await store.save(workflow, {
				// Every need is ready, so a schedule starts switched on.
				schedule: workflow.schedule
					? { ...workflow.schedule, enabled: true }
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

	const request_details = define_tool({
		name: 'request_details',
		description:
			'Ask the person for what the work cannot be done without and only they can give. Nothing is saved; creation stops until they answer, then starts again with their answers. One entry per missing thing: a label of a few words, the question, and an example answer when it helps.',
		parameters: obj({
			details: arr(
				obj({
					label: str(),
					question: str(),
					example: opt(str()),
				}),
			),
		}),
		// The model's own tool, like define_workflow.
		callers: ['model'],
		// Asking again for the same details changes nothing.
		replay: 'safe',
		execute: async (args) => {
			const questions = args.details.map((detail) => ({
				label: detail.label.trim(),
				question: detail.question.trim(),
				example: detail.example?.trim() || null,
			}));

			const problems = question_problems(questions);

			if (problems.length) throw new Error(problems.join(' '));

			return {
				output: [
					{
						type: 'text',
						text: 'Asked. Creation waits for the answers.',
					},
				],
				// Read back by the generate phase once this run has ended.
				details: { questions },
				control: { terminate: true },
			};
		},
	});

	const generate_extension = defineExtension({
		name: 'werker-generate',
		tools: [define_workflow, request_details],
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

						// define_workflow, request_details and the generator's brief;
						// with something to look at, also Code Mode and the read-only
						// tools, and no other tool of their extensions. Planning
						// is where the reasoning goes: the generator thinks at a
						// high level, where its model can, so the steps it
						// defines can run without it.
						await configure(tx, created.id, {
							thinkingLevel: 'high',
							extensions: inspection.tools.length
								? [...inspection.extensions, generate_extension]
								: [generate_extension],
							tools: [
								...inspection.tools,
								define_workflow,
								request_details,
							],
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

				spans?.conversation(conversation_id!, { kind: 'generation' });

				const handle = await runtime.conversation(
					conversation_id!,
					context,
				);

				const generator = await harness().conversation(
					conversation_id!,
					context,
				);

				if (!handle || !generator)
					throw new Error('Generation conversation missing');

				// What the generator thinks, says and looks at, published
				// as it happens for the page that follows creation. Lines
				// are numbered within this segment, so a replay after a
				// restart publishes the same lines again.
				const segment = `${task.input.segment ?? 0}.`;

				const creation = (
					line: Extract<RunEventData, { type: 'creation' }>,
				) => log('creation', `${line.kind}: ${line.text}`, line);

				const feed = creation_feed({
					prefix: segment,
					names: new Map(
						planning.connections.map((connection) => [
							connection.id,
							connection.name,
						]),
					),
					publish: (line) => creation({ type: 'creation', ...line }),
				});

				const watch = await generator.watch(context);

				const shown = (view: typeof watch.value) => ({
					entries: view.entries,
					live: view.docs['pi.live'],
				});

				feed.update(shown(watch.value));
				watch.start(async (call) => {
					if (call.kind === 'value') feed.update(shown(call.value));
				});

				const submission = await handle.submit(
					{
						type: 'input',
						content: creation_prompt(
							task.input.description ?? '',
							task.input.asked,
						),
						requestId: `${task.id}:generate`,
					},
					context,
				);

				const settled = await submission.wait(context);
				await watch.stop();
				await spans?.ended(conversation_id!);

				// The whole conversation, so nothing a throttle held back
				// or a restart skipped is left out.
				const said_so_far = await generator.entries(
					{ order: 'ascending' },
					200,
					undefined,
					context,
				);

				feed.finish({ entries: said_so_far.items });

				const workflow = await store.load();

				// Nothing saved, and the generator asked for details only
				// the person can give: the run waits for them.
				const questions = workflow
					? undefined
					: asked_details(said_so_far.items);

				if (questions?.length) {
					const needs = questions_text(questions);

					creation({
						type: 'creation',
						line: `${segment}asked`,
						kind: 'asked',
						text: needs,
						done: true,
					});
					await runtime.commit(
						() => ({
							status: 'terminal',
							outcome: {
								status: 'completed',
								result: {
									outputs: [],
									paused: { index: -1, needs, questions },
								},
							},
						}),
						context,
					);

					return;
				}

				// Nothing saved, because something the work needs is not set
				// up: the run waits for that, and creation then plans again.
				const setup = workflow
					? undefined
					: needed_setup(said_so_far.items);

				if (setup?.length) {
					const needs = setup_text(setup);

					creation({
						type: 'creation',
						line: `${segment}asked`,
						kind: 'setup',
						text: needs,
						done: true,
					});
					await runtime.commit(
						() => ({
							status: 'terminal',
							outcome: {
								status: 'completed',
								result: {
									outputs: [],
									paused: { index: -1, needs, setup },
								},
							},
						}),
						context,
					);

					return;
				}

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
					const page = await generator.entries(
						{
							minEntryId: settled.answer,
							maxEntryId: settled.answer,
						},
						1,
						undefined,
						context,
					);

					const said = page.items[0] ? answer_of(page.items[0]) : '';

					if (said) {
						problems = [said];
						// Its last words become the reason, in place.
						creation({
							type: 'creation',
							line: feed.last_said() ?? `${segment}refused`,
							kind: 'refused',
							text: said,
							done: true,
						});
					}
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

				spans?.conversation(conversation_id!, {
					kind: 'step',
					position: checkpoint.index,
				});

				const submission = await handle.submit(
					{
						type: 'input',
						content: prompt_for(step, checkpoint.outputs, answered),
						requestId: `${task.id}:step:${checkpoint.index}`,
					},
					context,
				);

				const settled = await submission.wait(context);
				// The step's turns are done, however it ended.
				await spans?.ended(conversation_id!);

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

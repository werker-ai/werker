import {
	abilities as registry_abilities,
	triggers as registry_triggers,
} from '@werkerai/domain';
import { service_offers, unsupported_parts } from '@werkerai/rules';
import type {
	Inspection,
	Planning,
	WorkflowTaskInput,
} from './types.ts';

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
export function planning_instructions(planning: Planning) {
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
export function generate_instructions(
	abilities: string,
	saved: readonly { name: string; instructions: string }[],
	planning: Planning,
	inspection: Inspection,
	options: { teams?: boolean } = {},
) {
	// Only where this run can make a factory.
	const team = options.teams
		? `

A third outcome is a team. A team (a factory) is a lead and specialists the person keeps working with in conversations: they send it requests over time and the lead delegates each one. Choose a team only when the description asks for one: a standing team, or an ongoing collaboration the person will direct with many different requests (for example "a team that researches competitors and that I can ask for briefings", or "set up a content team for our blog"). Work that can be stated once and run is an agent or a workflow however large it is, and work that repeats on a timetable is a schedule, not a team. For a team, do not call define_workflow or request_details: call define_factory once, with a short name for the team and, in description, what the team works on, keeping every detail the person gave. Werker creates the team and writes its members from that description.`
		: '';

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

Choose the simplest useful approach. Set kind "agent" for one coherent job: one agent can reason, make many tool calls, write files, and check its own work. Several actions do not by themselves need a workflow. Set kind "workflow" when explicit stages, handoffs, distinct responsibilities or independent verification make the work better. The same agent may serve several workflow steps. Do not invent stages just to make a workflow.${team}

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

import type {
	CreationOutcome,
	FactoryRole,
	GeneratedWorkflow,
	PlanSchedule,
} from '@werkerai/domain';
import { service_offers, type PlanConnection } from './plan.ts';

/**
 * What the person picked on /new, as the planner is told it: each
 * thing read again when the run starts, so a name or a step is the
 * one saved now. See apps/site/src/content/docs/engineering/ui.md.
 */
export type PickedFacts = {
	readonly connections: readonly {
		readonly id: string;
		readonly name: string;
		/** It searches the web: preferred, where the rest are required. */
		readonly search: boolean;
	}[];
	readonly agents: readonly {
		readonly name: string;
		readonly instructions: string;
	}[];
	readonly workflows: readonly {
		readonly name: string;
		readonly steps: readonly {
			readonly name: string;
			readonly agent: string;
			readonly instructions: string;
		}[];
	}[];
	readonly project: {
		readonly name: string;
		readonly file_count: number;
	} | null;
	/** A saved starter the team is made from, with its members. */
	readonly starter: {
		readonly name: string;
		/** Its teams in order; absent or one: the factory lead leads the one team. */
		readonly teams?: readonly {
			readonly name: string;
			readonly purpose: string;
		}[];
		readonly members: readonly {
			readonly role: FactoryRole;
			/** The member's team by name; absent for the lead or the first team. */
			readonly team?: string | undefined;
			readonly name: string;
			readonly responsibilities: string;
		}[];
	} | null;
	readonly kind: CreationOutcome | null;
	readonly schedule: PlanSchedule | null;
};

/** Whether a connection's service searches the web. */
export function is_search_service(connection: PlanConnection) {
	return service_offers(connection).some(
		(offer) => offer.ability === 'web_search',
	);
}

const weekdays = [
	'Sunday',
	'Monday',
	'Tuesday',
	'Wednesday',
	'Thursday',
	'Friday',
	'Saturday',
];

const two = (value: number) => String(value).padStart(2, '0');

/** A schedule in words, such as "every week on Monday at 09:00". */
export function schedule_words(schedule: PlanSchedule) {
	if (schedule.every === 'hour')
		return `every hour at ${two(schedule.minute)} minutes past`;

	const time = `${two(schedule.hour)}:${two(schedule.minute)}`;

	return schedule.every === 'day'
		? `every day at ${time}`
		: `every week on ${weekdays[schedule.weekday] ?? 'Monday'} at ${time}`;
}

const kind_words: Record<CreationOutcome, string> = {
	agent: 'an agent',
	workflow: 'a workflow',
	factory: 'a team',
};

/** What of the picks a team cannot take, in words; empty when nothing. */
function not_for_a_team(picked: PickedFacts) {
	return [
		picked.project ? 'a project to work in' : '',
		picked.agents.length ? 'a saved agent' : '',
		picked.workflows.length ? 'a saved workflow' : '',
		picked.schedule ? 'a schedule' : '',
	].filter(Boolean);
}

/**
 * Why the planner may not make `kind`, as a sentence it can act on;
 * null when it may. The person's `/agent`, `/workflow` or `/factory`
 * decides, and a team cannot take a project, saved work or a schedule.
 */
export function picked_kind_problem(
	picked: PickedFacts | undefined,
	kind: CreationOutcome,
) {
	if (!picked) return null;

	if (picked.kind && picked.kind !== kind)
		return `The person chose what is made: ${kind_words[picked.kind]}, not ${kind_words[kind]}. Make ${kind_words[picked.kind]}.`;

	const refused = not_for_a_team(picked);

	if (picked.starter && kind !== 'factory')
		return `The person picked the starter "${picked.starter.name}", so a team is made from it, not ${kind_words[kind]}. Make a team with define_factory.`;

	if (picked.starter && refused.length)
		return `The person picked the starter "${picked.starter.name}" and ${refused.join(' and ')}, which a team cannot take. Ask them to remove one.`;

	if (kind === 'factory' && refused.length)
		return `The person picked ${refused.join(' and ')}, which a team cannot take. Make an agent or a workflow.`;

	return null;
}

/**
 * Where a plan does not follow what the person picked, as sentences
 * the planner can act on; empty when it does. A search service is
 * preferred, so its absence is never a problem.
 */
export function picks_problems(
	picked: PickedFacts | undefined,
	plan: GeneratedWorkflow,
): string[] {
	if (!picked) return [];

	const kind = picked_kind_problem(picked, plan.kind ?? 'workflow');
	const lower = (name: string) => name.trim().toLowerCase();

	const listed = new Set(
		plan.agents.map((agent) => lower(agent.name)),
	);

	const used = new Set(plan.steps.map((step) => lower(step.agent)));

	const needed = new Set(
		(plan.needs ?? []).flatMap((need) =>
			need.connection ? [need.connection] : [],
		),
	);

	return [
		...(kind ? [kind] : []),
		...picked.agents.flatMap((agent) =>
			listed.has(lower(agent.name)) && used.has(lower(agent.name))
				? []
				: [
						`The person said to use the saved agent "${agent.name}": list it in agents under exactly that name and give it a step.`,
					],
		),
		...picked.connections.flatMap((connection) =>
			connection.search || needed.has(connection.id)
				? []
				: [
						`The person said to use the connected service "${connection.name}": list a need with ${connection.id} in connection, and name that id in the instructions of each step that uses it.`,
					],
		),
	];
}

/** One line of the planner's instructions for a picked connection. */
function connection_line(
	connection: PickedFacts['connections'][number],
) {
	return connection.search
		? `- Prefer "${connection.name}" (${connection.id}) for web search. It is preferred, not required: when another connected search service would give better results for this work, use that one instead and say in assumed which you used and why.`
		: `- Use the connected service "${connection.name}" (${connection.id}). The work must use it: list a need with this id in connection, and name the id in the instructions of each step that uses it.`;
}

/** One line of the planner's instructions for a picked workflow. */
function workflow_line(workflow: PickedFacts['workflows'][number]) {
	const steps = workflow.steps
		.map(
			(step, index) =>
				`  ${index + 1}. ${step.name} (agent "${step.agent}"): ${step.instructions.replace(/\s+/g, ' ').slice(0, 300)}`,
		)
		.join('\n');

	return `- Reuse the saved workflow "${workflow.name}". Start from its steps, listing each of its agents under exactly its saved name, and change only what the description asks. Its steps:\n${steps || '  (it has no steps yet)'}`;
}

/** One line per member of a picked starter, for the planner. */
const member_line = (
	member: NonNullable<PickedFacts['starter']>['members'][number],
	indent: string,
) => {
	const mark = {
		lead: ' (lead)',
		team_lead: ' (team lead)',
		member: '',
	}[member.role];

	return `${indent}- ${member.name}${mark}: ${member.responsibilities.replace(/\s+/g, ' ').slice(0, 300)}`;
};

/**
 * The members of a picked starter, for the planner: as a list with one
 * team; with more, the lead and then each team with its purpose.
 */
function starter_members(
	starter: NonNullable<PickedFacts['starter']>,
) {
	const teams = starter.teams ?? [];

	if (teams.length < 2)
		return starter.members
			.map((member) => member_line(member, '  '))
			.join('\n');

	const key = (name: string | undefined) =>
		(name ?? '').trim().toLowerCase();

	return [
		...starter.members
			.filter((member) => member.role === 'lead')
			.map((member) => member_line(member, '  ')),
		...teams.map((team, index) =>
			[
				`  - Team ${team.name}${team.purpose ? ` (${team.purpose})` : ''}:`,
				...starter.members
					.filter(
						(member) =>
							member.role !== 'lead' &&
							(key(member.team) === key(team.name) ||
								(index === 0 && !member.team)),
					)
					.map((member) => member_line(member, '    ')),
			].join('\n'),
		),
	].join('\n');
}

/** One line of the planner's instructions for a picked starter. */
function starter_line(starter: NonNullable<PickedFacts['starter']>) {
	const members = starter_members(starter);

	return `- Make a team with define_factory from the saved starter "${starter.name}". Its members are set by the starter and are not written from the description: do not describe another team or its members, and do not make an agent or a workflow. Give the team a name and, in description, what it works on. Its members:\n${members || '  (it has no members)'}`;
}

/**
 * The part of the planner's instructions that says what the person
 * picked; empty when they picked nothing the planner acts on.
 */
export function picks_instructions(picked: PickedFacts | undefined) {
	if (!picked) return '';

	const { project, schedule } = picked;

	const lines = [
		picked.kind
			? `- Make ${kind_words[picked.kind]}. This is decided: do not make anything else, and do not ask about it.`
			: '',
		...picked.connections.map(connection_line),
		...picked.agents.map(
			(agent) =>
				`- Reuse the saved agent "${agent.name}": list it in agents under exactly that name and give it a step.`,
		),
		...picked.workflows.map(workflow_line),
		picked.starter ? starter_line(picked.starter) : '',
		project
			? `- Work in the existing project "${project.name}" (${project.file_count} ${project.file_count === 1 ? 'file' : 'files'}). Its files are in /work when each step starts, and what the steps leave in /work is saved back to it as its next version. Plan the work as a change to that project: a step reads what is there first, and never starts again from nothing or in another folder. The work needs the shell and files.`
			: '',
		schedule
			? `- The schedule is ${schedule_words(schedule)} (${schedule.time_zone}). It is saved as picked whatever the description says about timing; leave the timing out of the agents' and steps' instructions.`
			: '',
		not_for_a_team(picked).length && !picked.kind && !picked.starter
			? '- Make an agent or a workflow, not a team: a team cannot take what was picked.'
			: '',
	].filter(Boolean);

	if (!lines.length) return '';

	return `

What the person picked. They chose these from menus beside the description. Each is an instruction, not a suggestion: follow it where you would have chosen otherwise, never ask about it, and list nothing under assumed for it except where a line below says so. A name after @ in the description is one of these.
${lines.join('\n')}`;
}

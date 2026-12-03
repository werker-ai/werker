import {
	arr,
	int,
	obj,
	oneOf,
	opt,
	str,
	type Static,
} from '@earendil-works/pi-schema';
import type {
	GeneratedWorkflow,
	NeedState,
	PlanNeed,
} from '@werkerai/domain';
import {
	is_offered_ability,
	offered_abilities,
	picked_image,
	picks_problems,
	plan_problems,
	unsupported_parts,
	web_readers,
	work_brief_problems,
} from '@werkerai/rules';
import * as v from 'valibot';
import { define_tool } from '../../tools/define.ts';
import { planned_task } from '../step/handoff.ts';
import type { Planning, WorkflowDependencies } from '../types.ts';
import { saved_brief } from './saved-brief.ts';

/** The hour a schedule gets when the description names none. */
const default_hour = 9;

const parameters = obj({
	// Optional for replaying generations started before kind existed.
	kind: opt(oneOf(['agent', 'workflow'])),
	name: str(),
	agents: arr(obj({ name: str(), instructions: str() })),
	steps: arr(
		obj({
			name: str(),
			agent: str(),
			method: str(),
			complete_when: str(),
			required_files: opt(arr(str())),
		}),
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
	// One of the images the brief lists; left out for the default.
	sandbox_image: opt(str()),
	// What done means and what was assumed; kept from the approved
	// brief when there is one. Optional for replaying generations
	// started before briefs.
	done: opt(arr(str())),
	assumed: opt(arr(str())),
});

type Defined = Static<typeof parameters>;

/** The needs the generator listed, trimmed, without any not offered. */
function planned_needs(needs: Defined['needs']): PlanNeed[] {
	return (needs ?? []).flatMap((need) =>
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
}

/** What the generator defined, trimmed, with the defaults filled in. */
function defined_workflow(
	args: Defined,
	needs: PlanNeed[],
	time_zone: string | null,
	sandbox_image: string | null,
): GeneratedWorkflow {
	if (
		args.steps.some((step) => step.required_files?.length) &&
		!needs.some((need) => need.ability === 'files')
	)
		throw new Error(
			'A step declares required files: include files in needs, or return its result in the summary without required files.',
		);

	return {
		kind: args.kind ?? 'workflow',
		name: args.name.trim(),
		agents: args.agents.map((agent) => ({
			name: agent.name.trim(),
			instructions: agent.instructions.trim(),
		})),
		steps: args.steps.map((step) => ({
			name: step.name.trim(),
			agent: step.agent.trim(),
			instructions: planned_task(step),
		})),
		schedule: args.schedule
			? {
					every: args.schedule.every,
					minute: args.schedule.minute ?? 0,
					hour: args.schedule.hour ?? default_hour,
					weekday: args.schedule.weekday ?? 1,
					time_zone:
						args.schedule.time_zone?.trim() || time_zone || 'UTC',
				}
			: null,
		needs,
		unsupported: (args.unsupported ?? []).map((part) => ({
			part: part.part,
			what: part.what.trim(),
		})),
		sandbox_image,
	};
}

/**
 * Throws, for the generator to plan again, when the plan waits for
 * something it does not have to wait for.
 */
function refuse_avoidable_waits(
	needs: readonly PlanNeed[],
	states: readonly NeedState[],
	connections: Planning['connections'],
) {
	// Keeping files is never a reason to stop by itself: without a
	// sandbox the result is the step's summary. Only work that
	// must run commands waits for a sandbox.
	if (
		states.some((need) => need.ability === 'files' && !need.ready) &&
		!needs.some((need) => need.ability === 'shell')
	)
		throw new Error(
			'No sandbox is set up, so a step cannot keep files. The result can be the step’s summary in markdown, with csv and chart blocks for tables and charts: take files out of needs and have the step put the result in its summary. List shell only when the work cannot be done without running commands.',
		);

	// Pages the sandbox cannot read can come through a connected
	// service that reads pages. The plan must name it, so creation
	// does not stop for web access that is already set up.
	const readers = web_readers(states, connections);

	if (readers.length)
		throw new Error(
			`The sandbox cannot read the pages this needs, and a connected service can: ${readers
				.map((reader) => `${reader.name} (${reader.id})`)
				.join(
					', ',
				)}. Give one of those ids in connection on the web need, and write that id and its request in the instructions of each step that reads pages.`,
		);
}

/** The needs that are not set up, as define_workflow's result keeps them. */
function lacking_needs(states: readonly NeedState[]) {
	return states.flatMap((need) =>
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
}

/**
 * The generator's tool that saves the agent or workflow it planned,
 * unless the plan has problems or needs something that is not set up.
 */
export function define_workflow_tool({
	planning,
	store,
	shaped,
}: Pick<WorkflowDependencies, 'planning' | 'store' | 'shaped'>) {
	return define_tool({
		name: 'define_workflow',
		description:
			'Save an agent or workflow and start its work. Choose kind agent for one coherent job (one agent and one task); workflow for useful staged coordination. Supply its name, agents with standing instructions, and tasks as ordered steps. sandbox_image is the listed image its sandbox starts from, when not the default. done is what "done" means and assumed is what you decided without asking, as short lines; every step is given both.',
		parameters,
		// The model's own tool: a generator script cannot save a plan.
		callers: ['model'],
		// Saving the same steps again is harmless.
		replay: 'safe',
		execute: async (args) => {
			const needs = planned_needs(args.needs);

			// An image that is not listed is refused, never started.
			const picked = picked_image(
				args.sandbox_image,
				planning.images,
			);

			const defined = defined_workflow(
				args,
				needs,
				planning.time_zone,
				picked.image,
			);

			// A schedule the person picked is the one saved, whatever
			// the generator gave.
			const workflow = planning.picked?.schedule
				? { ...defined, schedule: planning.picked.schedule }
				: defined;

			const brief = saved_brief(shaped, args);

			const problems = [
				...plan_problems(workflow, planning.connections),
				...picks_problems(planning.picked, workflow),
				...(picked.problem ? [picked.problem] : []),
				...work_brief_problems(brief),
			];

			if (problems.length) throw new Error(problems.join(' '));

			const states = planning.readiness(needs);

			refuse_avoidable_waits(needs, states, planning.connections);

			// Something the work needs is not set up: running it could
			// only fail, so nothing is saved. Creation stops and says what
			// is missing; once it is set up, creation plans again.
			const lacking = lacking_needs(states);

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
				sandbox_image: picked.image,
				brief,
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

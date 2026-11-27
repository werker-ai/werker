import type {
	AgentSnapshot,
	DefinitionSnapshot,
	FactorySnapshot,
	PresetSnapshot,
	StarterSnapshot,
	VersionChange,
	WorkflowSnapshot,
} from '@werkerai/domain';
import { starter_snapshot_changes } from './starters/diff.ts';
import { team_diff } from './starters/team-diff.ts';
import {
	field_changes,
	value_change,
	whole,
} from './version-fields.ts';

export { diff_lines } from './version-fields.ts';

const member_fields = {
	values: ['role', 'model_id', 'allowed_tools'],
	texts: ['responsibilities'],
} as const;

const no_member = {
	role: null,
	responsibilities: null,
	model_id: null,
	allowed_tools: null,
};

function agent_changes(before: AgentSnapshot, after: AgentSnapshot) {
	return [
		...field_changes(null, before, after, {
			values: ['name'],
			texts: ['instructions', 'task'],
		}),
		...field_changes(
			null,
			before.member ?? no_member,
			after.member ?? no_member,
			member_fields,
		),
	];
}

type Step = WorkflowSnapshot['steps'][number];

/**
 * Which step of `before` each step of `after` was: the one with the
 * same name, else an unclaimed one at the same place (a renamed
 * step), else none (a new step). Indexes into `before`, or -1.
 */
function match_steps(
	before: readonly Step[],
	after: readonly Step[],
) {
	const key = (step: Step) => step.name.trim().toLowerCase();
	const taken = new Set<number>();

	const by_name = after.map((step) => {
		const at = before.findIndex(
			(candidate, index) =>
				!taken.has(index) && key(candidate) === key(step),
		);

		if (at >= 0) taken.add(at);

		return at;
	});

	return by_name.map((at, index) => {
		if (at >= 0 || index >= before.length || taken.has(index))
			return at;
		taken.add(index);

		return index;
	});
}

function workflow_changes(
	before: WorkflowSnapshot,
	after: WorkflowSnapshot,
	names: Readonly<Record<string, string>>,
) {
	const agent = (step: Step) =>
		names[step.agent_id] ?? step.agent_id.slice(0, 8);

	const part = (step: Step, index: number) =>
		({ kind: 'step', label: `${index + 1}. ${step.name}` }) as const;

	const matches = match_steps(before.steps, after.steps);
	const kept = matches.filter((at) => at >= 0);
	// Where each kept step stood among the kept ones, before the change.
	const order = kept.toSorted((a, b) => a - b);

	return [
		...field_changes(null, before, after, {
			values: ['name'],
			texts: ['description'],
		}),
		...after.steps.flatMap((step, index) => {
			const at = matches[index] ?? -1;
			const was = before.steps[at];

			if (!was)
				return [whole(part(step, index), 'added', step.instructions)];

			return [
				...(order.indexOf(at) === kept.indexOf(at)
					? []
					: value_change(
							part(step, index),
							'position',
							at + 1,
							index + 1,
						)),
				...field_changes(
					part(step, index),
					{ ...was, agent: agent(was) },
					{ ...step, agent: agent(step) },
					{ values: ['name', 'agent'], texts: ['instructions'] },
				),
			];
		}),
		...before.steps.flatMap((step, index) =>
			kept.includes(index)
				? []
				: [whole(part(step, index), 'removed', step.instructions)],
		),
	];
}

function factory_changes(
	before: FactorySnapshot,
	after: FactorySnapshot,
) {
	const part = (member: { name: string }) =>
		({ kind: 'member', label: member.name }) as const;

	const earlier = new Map(
		before.members.map((member) => [member.agent_id, member]),
	);

	const later = new Set(
		after.members.map((member) => member.agent_id),
	);

	const teams = team_diff(before, after);

	return [
		...field_changes(null, before, after, {
			values: ['name', 'turn_limit', 'listen'],
			texts: ['description', 'conversation_prompt'],
		}),
		...teams.changes,
		...after.members.flatMap((member) => {
			const was = earlier.get(member.agent_id);

			return was
				? [
						...field_changes(part(member), was, member, {
							values: ['name', ...member_fields.values],
							texts: ['instructions', ...member_fields.texts],
						}),
						...teams.moved(was, member),
					]
				: [whole(part(member), 'added', member.responsibilities)];
		}),
		...before.members.flatMap((member) =>
			later.has(member.agent_id)
				? []
				: [whole(part(member), 'removed', member.responsibilities)],
		),
	];
}

const preset_changes = (
	before: PresetSnapshot,
	after: PresetSnapshot,
) =>
	field_changes(null, before, after, {
		values: ['customised', 'name', 'model_id', 'allowed_tools'],
		texts: ['instructions', 'responsibilities'],
	});

/** A factory's snapshot: its members are agents. A starter's are not. */
const is_factory = (
	snapshot: FactorySnapshot | StarterSnapshot,
): snapshot is FactorySnapshot =>
	snapshot.members.every((member) => 'agent_id' in member);

/**
 * What differs between two versions of one definition, field by
 * field: the definition's own fields first, then each step or member;
 * within each, short values before long texts. `agent_names` gives
 * the names shown for the agents a workflow's steps name. Empty when
 * the snapshots are the same, or are not of the same kind.
 */
export function diff_versions(
	before: DefinitionSnapshot,
	after: DefinitionSnapshot,
	agent_names: Readonly<Record<string, string>> = {},
): VersionChange[] {
	if ('task' in before && 'task' in after)
		return agent_changes(before, after);

	if ('steps' in before && 'steps' in after)
		return workflow_changes(before, after, agent_names);

	if ('members' in before && 'members' in after)
		return is_factory(before) && is_factory(after)
			? factory_changes(before, after)
			: starter_snapshot_changes(before, after);

	if ('customised' in before && 'customised' in after)
		return preset_changes(before, after);

	return [];
}

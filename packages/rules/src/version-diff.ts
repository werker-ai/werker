import type {
	AgentSnapshot,
	DefinitionSnapshot,
	DiffLine,
	FactorySnapshot,
	PresetSnapshot,
	VersionChange,
	VersionValue,
	WorkflowSnapshot,
} from '@werkerai/domain';

type Part = VersionChange['part'];

/** Above this many line pairs, two texts are shown whole, not compared. */
const most_line_pairs = 250_000;

/**
 * Two texts line by line: the lines both have, in order (their
 * longest common subsequence), with those only the first has as
 * removed and those only the second has as added.
 */
export function diff_lines(
	before: string,
	after: string,
): DiffLine[] {
	const a = before === '' ? [] : before.split('\n');
	const b = after === '' ? [] : after.split('\n');

	if (a.length * b.length > most_line_pairs)
		return [
			...a.map((text) => ({ kind: 'removed' as const, text })),
			...b.map((text) => ({ kind: 'added' as const, text })),
		];

	// common[i][j]: lines the texts share from line i of one and j of the other.
	const common = Array.from({ length: a.length + 1 }, () =>
		Array.from({ length: b.length + 1 }, () => 0),
	);

	for (let i = a.length - 1; i >= 0; i--)
		for (let j = b.length - 1; j >= 0; j--)
			common[i]![j] =
				a[i] === b[j]
					? common[i + 1]![j + 1]! + 1
					: Math.max(common[i + 1]![j]!, common[i]![j + 1]!);

	const lines: DiffLine[] = [];
	let i = 0;
	let j = 0;

	while (i < a.length || j < b.length) {
		if (i < a.length && j < b.length && a[i] === b[j]) {
			lines.push({ kind: 'same', text: a[i]! });
			i++;
			j++;
		} else if (
			j >= b.length ||
			(i < a.length && common[i + 1]![j]! >= common[i]![j + 1]!)
		) {
			lines.push({ kind: 'removed', text: a[i++]! });
		} else {
			lines.push({ kind: 'added', text: b[j++]! });
		}
	}

	return lines;
}

type Text = string | null;

/** One short value's change, or nothing when both sides have the same. */
function value_change(
	part: Part,
	field: string,
	before: VersionValue,
	after: VersionValue,
): VersionChange[] {
	if (JSON.stringify(before) === JSON.stringify(after)) return [];

	return [
		{ part, field, kind: 'changed', before, after, lines: null },
	];
}

/** A text's change, line by line when either side has several lines. */
function text_change(
	part: Part,
	field: string,
	before: Text,
	after: Text,
): VersionChange[] {
	if (before === after) return [];

	const several = `${before ?? ''}${after ?? ''}`.includes('\n');

	return [
		{
			part,
			field,
			kind: 'changed',
			before,
			after,
			lines: several ? diff_lines(before ?? '', after ?? '') : null,
		},
	];
}

/**
 * The named fields of two records that differ: the short values in
 * the order given, then the texts.
 */
function field_changes<Values extends string, Texts extends string>(
	part: Part,
	before: Readonly<
		Record<Values, VersionValue> & Record<Texts, Text>
	>,
	after: Readonly<Record<Values, VersionValue> & Record<Texts, Text>>,
	fields: { values: readonly Values[]; texts: readonly Texts[] },
) {
	return [
		...fields.values.flatMap((field) =>
			value_change(part, field, before[field], after[field]),
		),
		...fields.texts.flatMap((field) =>
			text_change(part, field, before[field], after[field]),
		),
	];
}

/** A step or member that one version has and the other lacks. */
const whole = (
	part: NonNullable<Part>,
	kind: 'added' | 'removed',
	text: string,
): VersionChange => ({
	part,
	field: part.kind,
	kind,
	before: kind === 'removed' ? text : null,
	after: kind === 'added' ? text : null,
	lines: null,
});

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

	return [
		...field_changes(null, before, after, {
			values: ['name', 'turn_limit', 'listen'],
			texts: ['description', 'conversation_prompt'],
		}),
		...after.members.flatMap((member) => {
			const was = earlier.get(member.agent_id);

			return was
				? field_changes(part(member), was, member, {
						values: ['name', ...member_fields.values],
						texts: ['instructions', ...member_fields.texts],
					})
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
		return factory_changes(before, after);

	if ('customised' in before && 'customised' in after)
		return preset_changes(before, after);

	return [];
}

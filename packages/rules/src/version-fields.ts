import type {
	DiffLine,
	VersionChange,
	VersionValue,
} from '@werkerai/domain';

export type Part = VersionChange['part'];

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
export function value_change(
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
export function text_change(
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
export function field_changes<
	Values extends string,
	Texts extends string,
>(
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
export const whole = (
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

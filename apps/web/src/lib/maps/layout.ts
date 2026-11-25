import type { MapLink, MapStage } from './types.ts';

/** Room per stage: the card plus the gap to the next. */
export const map_cell = { width: 300, height: 170 } as const;

/** Space kept on the left for the row labels. */
export const row_label_width = 150;

export type Side = 'left' | 'right' | 'top' | 'bottom';

/** Where a stage's card goes on the canvas. */
export function stage_position(stage: MapStage) {
	return {
		x: row_label_width + stage.column * map_cell.width,
		y: stage.row * map_cell.height,
	};
}

/**
 * Which sides a link leaves and enters by. To the next card along a
 * row it runs left to right; any other link along a row arcs over the
 * top so it does not run through the cards between; across rows it
 * runs top to bottom.
 */
export function link_sides(
	from: MapStage,
	to: MapStage,
): { out: Side; in: Side } {
	if (from.row === to.row)
		return to.column === from.column + 1
			? { out: 'right', in: 'left' }
			: { out: 'top', in: 'top' };

	return to.row > from.row
		? { out: 'bottom', in: 'top' }
		: { out: 'top', in: 'bottom' };
}

/** Links between stages that exist, each with its sides. */
export function placed_links<Id extends string, Label>(
	stages: readonly MapStage<Id>[],
	links: readonly MapLink<Id, Label>[],
) {
	const by_id = new Map(stages.map((stage) => [stage.id, stage]));

	return links.flatMap((link) => {
		const from = by_id.get(link.from);
		const to = by_id.get(link.to);

		return from && to
			? [{ ...link, sides: link_sides(from, to) }]
			: [];
	});
}

/**
 * Columns for parts that depend on each other: a part that depends on
 * nothing is column 0, and every other part sits one past the deepest
 * part it depends on. The result is flipped so callers come first.
 */
export function dependency_columns(
	depends_on: Readonly<Record<string, readonly string[]>>,
) {
	const depth = new Map<string, number>();

	const depth_of = (
		name: string,
		seen: readonly string[],
	): number => {
		const known = depth.get(name);

		if (known !== undefined) return known;

		// A cycle would never end; the boundary check forbids one.
		if (seen.includes(name)) return 0;

		const below = (depends_on[name] ?? []).map((dependency) =>
			depth_of(dependency, [...seen, name]),
		);

		const value = below.length ? Math.max(...below) + 1 : 0;

		depth.set(name, value);

		return value;
	};

	const names = Object.keys(depends_on);

	const deepest = Math.max(
		0,
		...names.map((name) => depth_of(name, [])),
	);

	const rows = new Map<number, number>();

	return Object.fromEntries(
		names.map((name) => {
			const column = deepest - depth_of(name, []);
			const row = rows.get(column) ?? 0;

			rows.set(column, row + 1);

			return [name, { column, row }];
		}),
	);
}

/** Whether `to` can also be reached from `from` through another part. */
export function is_implied(
	depends_on: Readonly<Record<string, readonly string[]>>,
	from: string,
	to: string,
) {
	const reaches = (name: string, seen: readonly string[]): boolean =>
		(depends_on[name] ?? []).some(
			(next) =>
				next === to ||
				(!seen.includes(next) && reaches(next, [...seen, next])),
		);

	return (depends_on[from] ?? []).some(
		(via) => via !== to && reaches(via, [via]),
	);
}

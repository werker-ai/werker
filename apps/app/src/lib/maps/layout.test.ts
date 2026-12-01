import { expect, test } from 'vitest';
import {
	dependency_columns,
	is_implied,
	link_sides,
	placed_links,
} from './layout.ts';
import type { MapStage } from './types.ts';

const stage = (
	id: string,
	row: number,
	column: number,
): MapStage => ({
	id,
	kind: 'app',
	row,
	column,
	sources: [],
});

test('a link to the next card runs left to right', () => {
	expect(link_sides(stage('a', 0, 0), stage('b', 0, 1))).toEqual({
		out: 'right',
		in: 'left',
	});
});

test('a link back, or past a card, arcs over the top', () => {
	const over = { out: 'top', in: 'top' };

	expect(link_sides(stage('a', 0, 3), stage('b', 0, 1))).toEqual(
		over,
	);
	expect(link_sides(stage('a', 0, 0), stage('b', 0, 2))).toEqual(
		over,
	);
});

test('a link between rows runs top to bottom, either way', () => {
	expect(link_sides(stage('a', 0, 0), stage('b', 2, 4))).toEqual({
		out: 'bottom',
		in: 'top',
	});
	expect(link_sides(stage('a', 2, 0), stage('b', 0, 4))).toEqual({
		out: 'top',
		in: 'bottom',
	});
});

test('a link to a stage that is not on the map is left out', () => {
	expect(
		placed_links([stage('a', 0, 0)], [{ from: 'a', to: 'missing' }]),
	).toEqual([]);
});

const depends_on = {
	domain: [],
	db: ['domain'],
	core: ['domain', 'db'],
	web: ['core', 'domain'],
	worker: ['core'],
};

test('callers come first and what nothing depends on comes last', () => {
	expect(dependency_columns(depends_on)).toEqual({
		domain: { column: 3, row: 0 },
		db: { column: 2, row: 0 },
		core: { column: 1, row: 0 },
		web: { column: 0, row: 0 },
		worker: { column: 0, row: 1 },
	});
});

test('a dependency also reached through another part is implied', () => {
	expect(is_implied(depends_on, 'web', 'domain')).toBe(true);
	expect(is_implied(depends_on, 'web', 'core')).toBe(false);
	expect(is_implied(depends_on, 'db', 'domain')).toBe(false);
});

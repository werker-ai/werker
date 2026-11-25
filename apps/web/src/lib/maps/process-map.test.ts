import {
	abilities,
	record_tables,
	things,
	tools,
	triggers,
	type RunStatus,
} from '@werkerai/domain';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { maps_copy } from '../messaging.ts';
import { app_stages } from './app-map.ts';
import { process_links, process_stages } from './process-map.ts';
import type { MapStage } from './types.ts';

const stages: readonly MapStage[] = process_stages;
const root = join(import.meta.dirname, '..', '..', '..', '..', '..');
const web = join(root, 'apps', 'web');

const named = (
	pick: (stage: MapStage) => readonly string[] | undefined,
) => new Set(stages.flatMap((stage) => pick(stage) ?? []));

/** Registry ids no stage names, so the failure says which to place. */
const unplaced = (
	ids: readonly string[],
	pick: (stage: MapStage) => readonly string[] | undefined,
) => ids.filter((id) => !named(pick).has(id));

test('every record, table, tool, ability and trigger is on the map', () => {
	expect({
		things: unplaced(Object.keys(things), (stage) => stage.things),
		tables: unplaced(
			Object.keys(record_tables),
			(stage) => stage.tables,
		),
		tools: unplaced(Object.keys(tools), (stage) => stage.tools),
		abilities: unplaced(
			Object.keys(abilities),
			(stage) => stage.abilities,
		),
		triggers: unplaced(
			Object.keys(triggers),
			(stage) => stage.triggers,
		),
	}).toEqual({
		things: [],
		tables: [],
		tools: [],
		abilities: [],
		triggers: [],
	});
});

test('every run status is on the map', () => {
	// A status added to `RunStatus` fails to compile here until listed.
	const statuses: Record<RunStatus, true> = {
		queued: true,
		running: true,
		done: true,
		failed: true,
		needs_input: true,
		cancelled: true,
	};

	expect(
		Object.keys(statuses).filter(
			(status) => !named((stage) => stage.statuses).has(status),
		),
	).toEqual([]);
});

test('every page a stage opens exists', () => {
	const page_of = (route: string) =>
		join(web, 'src', 'routes', '(app)', route, '+page.svelte');

	const missing = stages.flatMap((stage) =>
		stage.route && !existsSync(page_of(stage.route))
			? [`${stage.id}: ${stage.route}`]
			: [],
	);

	expect(missing).toEqual([]);
});

test('every file a stage points to exists', () => {
	const missing = [...stages, ...app_stages].flatMap((stage) =>
		stage.sources
			.filter((source) => !existsSync(join(root, source)))
			.map((source) => `${stage.id}: ${source}`),
	);

	expect(missing).toEqual([]);
});

test('no two stages share a place, and every link joins two stages', () => {
	const places = stages.map(
		(stage) => `${stage.row}:${stage.column}`,
	);

	const ids = new Set(stages.map((stage) => stage.id));

	expect(new Set(places).size).toBe(places.length);
	expect(
		process_links.filter(
			(link) => !ids.has(link.from) || !ids.has(link.to),
		),
	).toEqual([]);
});

test('every workspace in the boundary policy is described', () => {
	expect(app_stages.map((stage) => stage.id).sort()).toEqual(
		Object.keys(maps_copy.workspaces).sort(),
	);
});

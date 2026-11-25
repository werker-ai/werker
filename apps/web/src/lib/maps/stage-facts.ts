import {
	abilities,
	adapters,
	record_tables,
	things,
	tools,
	triggers,
	type RegistryStatus,
} from '@werkerai/domain';
import type { MapStage } from './types.ts';

type Entry = {
	readonly status: RegistryStatus;
	readonly summary: string;
};

const entry = (id: string, value: Entry) => ({
	id,
	summary: value.summary,
	status: value.status,
});

/**
 * What the registry says today about everything a stage names: the
 * summaries, tables and statuses shown on its card are read here, so
 * they change when the registry does.
 */
export function stage_facts(stage: MapStage) {
	return {
		things: (stage.things ?? []).map((id) => ({
			...entry(id, things[id]),
			created_by: things[id].created_by,
			tables: Object.keys(things[id].tables),
		})),
		tables: (stage.tables ?? []).map((id) => ({
			id,
			summary: record_tables[id].reason,
		})),
		tools: (stage.tools ?? []).map((id) => ({
			id,
			only: 'only' in tools[id] ? tools[id].only : undefined,
		})),
		abilities: (stage.abilities ?? []).map((id) =>
			entry(id, abilities[id]),
		),
		triggers: (stage.triggers ?? []).map((id) =>
			entry(id, triggers[id]),
		),
		adapters: Object.entries(adapters)
			.filter(([, adapter]) => stage.adapters?.includes(adapter.kind))
			.map(([id]) => id),
	};
}

/** Nothing that starts this stage is built yet. */
export function is_planned(stage: MapStage) {
	const starts = stage.triggers ?? [];

	return (
		starts.length > 0 &&
		starts.every((id) => triggers[id].status === 'planned')
	);
}

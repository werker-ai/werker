import type {
	AbilityId,
	RunStatus,
	ThingId,
	ToolName,
	TriggerId,
	adapters,
	record_tables,
} from '@werkerai/domain';

/** Who or what does a stage; the map colours and filters by it. */
export type MapKind =
	| 'person'
	| 'app'
	| 'worker'
	| 'sandbox'
	| 'package';

export type RecordTable = keyof typeof record_tables;

export type AdapterKind =
	(typeof adapters)[keyof typeof adapters]['kind'];

/**
 * One stage of a map. `row` and `column` place it on a grid; the
 * registry ids say what it creates and uses, and the page reads their
 * summaries, tables and status from `@werkerai/domain` as they are now.
 */
export type MapStage<Id extends string = string> = {
	readonly id: Id;
	readonly kind: MapKind;
	readonly row: number;
	readonly column: number;
	/** The page where it happens, when there is one. */
	readonly route?: string;
	/** Records it creates or changes. */
	readonly things?: readonly ThingId[];
	/** Supporting tables it writes that are not a thing. */
	readonly tables?: readonly RecordTable[];
	readonly tools?: readonly ToolName[];
	readonly abilities?: readonly AbilityId[];
	readonly triggers?: readonly TriggerId[];
	/** Run statuses a run can have here. */
	readonly statuses?: readonly RunStatus[];
	/** Lists the registry's adapters of these kinds. */
	readonly adapters?: readonly AdapterKind[];
	/** Third-party packages only this part may use. */
	readonly owns?: readonly string[];
	/** Files to read for more, from the repository root. */
	readonly sources: readonly string[];
};

/** `label` names a key of the map's link labels. */
export type MapLink<Id extends string = string, Label = string> = {
	readonly from: Id;
	readonly to: Id;
	readonly label?: Label;
	/** Also reachable another way: drawn faintly. */
	readonly implied?: boolean;
};

/** What a map says in words, by stage id. */
export type StageCopy = {
	readonly title: string;
	readonly summary: string;
};

/**
 * Versions of saved definitions: a full snapshot of an agent, a
 * workflow, a factory or a factory role preset each time it changes,
 * with who changed it and why. The audit log says that something was
 * edited; a version holds what it was, so a change can be read and
 * undone.
 */

import type { AuditSource } from './audit.ts';

/** The kinds of definition that keep versions. */
export const versioned_types = [
	'agent',
	'workflow',
	'factory',
	'factory_preset',
	'factory_starter',
] as const;

export type VersionedType = (typeof versioned_types)[number];

/** One definition: an agent, workflow or factory ID, or a preset's role. */
export type VersionedEntity = {
	readonly type: VersionedType;
	readonly id: string;
};

/** What a factory holds about one of its members, beside the agent. */
export type MemberSettings = {
	role: 'lead' | 'team_lead' | 'member';
	/** The member's team by name; absent for the factory lead and in versions saved before teams. */
	team?: string;
	responsibilities: string;
	model_id: string;
	allowed_tools: string[];
};

export type AgentSnapshot = {
	name: string;
	instructions: string;
	task: string;
	/** Its place in a factory; null for an agent outside one. */
	member: (MemberSettings & { factory_id: string }) | null;
};

export type WorkflowSnapshot = {
	name: string;
	description: string;
	steps: { name: string; agent_id: string; instructions: string }[];
};

export type FactorySnapshot = {
	name: string;
	description: string;
	conversation_prompt: string | null;
	turn_limit: number | null;
	listen: boolean;
	/** Absent in versions saved before teams: one team. */
	teams?: { name: string; purpose: string }[];
	members: (MemberSettings & {
		agent_id: string;
		name: string;
		instructions: string;
	})[];
};

export type PresetSnapshot = {
	/** False for the built-in preset: the tenant has no version of its own. */
	customised: boolean;
	name: string;
	instructions: string;
	responsibilities: string;
	model_id: string | null;
	allowed_tools: string[] | null;
};

/** A starter: its name, description, members and room settings. */
export type StarterSnapshot = {
	name: string;
	description: string;
	conversation_prompt: string | null;
	turn_limit: number | null;
	listen: boolean;
	/** Absent in versions saved before teams: one team. */
	teams?: { name: string; purpose: string }[];
	members: {
		role: 'lead' | 'team_lead' | 'member';
		team?: string;
		name: string;
		instructions: string;
		responsibilities: string;
		model_id: string;
		allowed_tools: string[];
	}[];
};

export type SnapshotOf = {
	agent: AgentSnapshot;
	workflow: WorkflowSnapshot;
	factory: FactorySnapshot;
	factory_preset: PresetSnapshot;
	factory_starter: StarterSnapshot;
};

export type DefinitionSnapshot = SnapshotOf[VersionedType];

/**
 * Who is changing a definition, and why. Mirrors the audit log's
 * `source` and actor: a signed-in person, Werker itself, or an agent.
 */
export type ChangeAuthor = {
	readonly source: AuditSource;
	readonly actor_user_id?: string | null;
	/** The person's email as it was then, or an agent's name. */
	readonly actor_label?: string | null;
	readonly reason?: string | null;
	/** The run that made or motivated the change, when there is one. */
	readonly run_id?: string | null;
};

/** One saved version, as it is read back. */
export type DefinitionVersion = {
	readonly id: string;
	readonly entity_type: VersionedType;
	readonly entity_id: string;
	/** Counts up from 1 for each definition. */
	readonly version: number;
	readonly snapshot: DefinitionSnapshot;
	readonly source: AuditSource;
	readonly actor_user_id: string | null;
	readonly actor_label: string | null;
	readonly reason: string | null;
	/** The run that made or motivated the change; null when none. */
	readonly run_id: string | null;
	readonly created_at: string;
};

/** One line of a text as it changed between two versions. */
export type DiffLine = {
	readonly kind: 'same' | 'added' | 'removed';
	readonly text: string;
};

export type VersionValue =
	| string
	| number
	| boolean
	| readonly string[]
	| null;

/** One field that differs between a version and the one before it. */
export type VersionChange = {
	/** The step or member the field belongs to; null for the definition itself. */
	readonly part: {
		readonly kind: 'step' | 'member' | 'team';
		readonly label: string;
	} | null;
	/**
	 * A snapshot field, or `step`, `member` or `team` for one added or
	 * removed whole. A team renamed is part `team` (its name after),
	 * field `name`; a member moved between teams is its part with field
	 * `team`, before and after the team names.
	 */
	readonly field: string;
	readonly kind: 'changed' | 'added' | 'removed';
	readonly before: VersionValue;
	readonly after: VersionValue;
	/** The line-by-line change, when either side has several lines. */
	readonly lines: readonly DiffLine[] | null;
};

/** A version in a definition's history, with what it changed. */
export type HistoryEntry = Omit<DefinitionVersion, 'snapshot'> & {
	/** Empty for the first version. */
	readonly changes: readonly VersionChange[];
	/** The definition as it is now. */
	readonly current: boolean;
};

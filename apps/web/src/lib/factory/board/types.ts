import type { FactoryRole } from '@werkerai/domain';

/**
 * A factory's or a starter's teams as the team board edits them. Teams
 * and members carry a key the board keeps while it works; a team's
 * `id` and a member's `agent_id` are null until the factory saves them
 * (always null for a starter, which has no IDs).
 */

/** What a member is made of, as its editor and a preset have it. */
export type MemberFields = {
	name: string;
	instructions: string;
	responsibilities: string;
	model_id: string;
	allowed_tools: string[];
};

export type BoardTeam = {
	key: string;
	id: string | null;
	name: string;
	purpose: string;
};

export type BoardMember = MemberFields & {
	key: string;
	agent_id: string | null;
	role: FactoryRole;
	/** The key of the member's team; null only for the factory lead. */
	team: string | null;
};

export type Board = {
	teams: BoardTeam[];
	members: BoardMember[];
};

/** What a new lead and a new member start as. */
export type BoardPresets = {
	lead: MemberFields;
	member: MemberFields;
};

/**
 * A starter's board removes a team with its members; a factory's keeps
 * every member, so a team must be empty before it goes.
 */
export type BoardKind = 'starter' | 'factory';

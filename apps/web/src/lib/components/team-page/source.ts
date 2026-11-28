import type {
	Board,
	BoardMember,
	BoardPresets,
} from '#lib/factory/board/types.js';
import type { MemberInput } from '#lib/factory/starter.js';
import type {
	FactoryRoomSettings,
	HistoryEntry,
	RunModel,
	StarterChangeState,
	StarterCopyPreview,
	StarterDrift,
	StarterOutcomes,
} from '@werkerai/domain';

/**
 * What the team page shows and saves, for a saved team ("starter",
 * `/factories/teams/<id>`) or a factory (`/factories/<id>/team`). The
 * route reads it and passes the save functions; the page shows what
 * each kind has.
 */
type Common = {
	id: string;
	name: string;
	description: string;
	board: Board;
	/** The latest change by asking, live. */
	change: StarterChangeState;
	room: FactoryRoomSettings;
	builtin: { conversation_prompt: string; turn_limit: number };
	/** Newest first. */
	history: readonly HistoryEntry[];
	models: readonly RunModel[];
	/** The member tools the workspace has. */
	tools: readonly string[];
	/** The conversation prompt a member is given. */
	prompt: string;
	presets: BoardPresets;
	editable: boolean;
	deletable: boolean;
};

/** What both kinds save. */
type Saves = {
	change_team: (next: Board, reason: string) => Promise<void>;
	save_member: (
		member: BoardMember,
		input: MemberInput,
	) => Promise<void>;
	save_room: (settings: FactoryRoomSettings) => Promise<void>;
	/** Deletes it; the page then goes back to where it was listed. */
	remove: () => Promise<void>;
};

export type StarterSource = Common &
	Saves & {
		kind: 'starter';
		outcomes: StarterOutcomes;
		drift: readonly StarterDrift[];
		rename: (input: {
			name: string;
			description: string;
		}) => Promise<void>;
		copy_in: (factory: StarterDrift) => Promise<void>;
	};

export type FactorySource = Common &
	Saves & {
		kind: 'factory';
		/** The saved team it came from or was saved as; null when none. */
		starter: { id: string; name: string } | null;
		remove_member: (member: BoardMember) => Promise<void>;
		save_as: () => Promise<{ name: string }>;
		preview: () => PromiseLike<StarterCopyPreview | null>;
		update: () => Promise<{ name: string }>;
	};

export type TeamSource = StarterSource | FactorySource;

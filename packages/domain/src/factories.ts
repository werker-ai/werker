import type { WorkBrief } from './agents.ts';

export const factory_presets = {
	'preset:lead': {
		role: 'lead',
		name: 'Factory lead',
		instructions:
			'Coordinate the work, clarify the request and report progress and results to the user.',
		responsibilities:
			'Coordinate the work, delegate to specialists and report results to the user.',
	},
	'preset:member': {
		role: 'member',
		name: 'Unassigned specialist',
		instructions:
			'Carry out the assigned work within your responsibilities and report your results clearly.',
		responsibilities:
			'Carry out the work the lead delegates and report the results.',
	},
} as const;

/**
 * How members talk in a room, unless a factory sets its own. The
 * runtime adds who the member is and who it can ask.
 */
export const factory_conversation_prompt = `You are a member of a small team working in a shared room. Everyone in the room is given every message in it.

- Prefer short, concise messages. Do not repeat what others have said.
- You were addressed, so contribute from your own responsibilities.
- Your final report for this turn is posted to the room as your message. Do not reply only to acknowledge.
- To get input or work from other members, call ask_members with their ids and one message, then finish. You get another turn once they have all replied.
- Address only the members who must act or decide. Do not ask others to do what is yours to do.
- To work something out with a few members away from this room, call open_room instead.
- When a message does not address you, you are only reading it. Stay quiet unless it falls squarely within your responsibilities and no member it addresses covers it.`;

/**
 * Turns one user message may set off, unless a factory sets its own.
 * Members can ask each other, so without a limit two of them could
 * keep a room going, and spending, indefinitely.
 */
export const factory_default_turn_limit = 24;

/**
 * What a member reports to stay quiet after reading a message that
 * did not address it. It is never posted to the room.
 */
export const factory_quiet_reply = '(quiet)';

/**
 * The most specialists a team written from a brief has. The fewest is
 * one, or as many as the factory already has: a member is never
 * removed, as it may have conversations.
 */
export const factory_max_specialists = 4;

export function factory_preset(id: string) {
	if (id === 'preset:lead') return factory_presets['preset:lead'];

	if (id === 'preset:member') return factory_presets['preset:member'];

	return undefined;
}

/**
 * What a new factory member of one role starts from: the built-in
 * preset, or the tenant's edited version of it.
 */
export type FactoryPreset = {
	role: 'lead' | 'member';
	name: string;
	instructions: string;
	responsibilities: string;
	/** Null: the first model the tenant offers. */
	model_id: string | null;
	/** Null: no tools for a lead, every available tool for a specialist. */
	allowed_tools: string[] | null;
	/** False while the tenant still uses the built-in preset. */
	customised: boolean;
};

export type FactoryMember = {
	id: string;
	agent_id: string;
	name: string;
	/** The member agent's standing instructions. */
	instructions: string;
	role: 'lead' | 'member';
	responsibilities: string;
	model_id: string;
	allowed_tools: string[];
	/**
	 * The listed image this member's sandbox starts from, as its
	 * team's generator picked it. Absent or null: the default image.
	 */
	sandbox_image?: string | null;
};

export type Factory = {
	id: string;
	name: string;
	/** What the team works on: its purpose. */
	description: string;
	/**
	 * What "done" means and what was assumed, as shaping approved them;
	 * null when the factory was made without a brief.
	 */
	brief: WorkBrief | null;
	/** The factory's own conversation prompt; null means the built-in. */
	conversation_prompt: string | null;
	/** Turns one user message may set off; null means the built-in limit. */
	turn_limit: number | null;
	/** Whether members not addressed in a room read each message. */
	listen: boolean;
	/**
	 * The starter this factory was created from, or first saved as:
	 * the one "Update starter" writes back to. Null when it has none.
	 */
	starter: { id: string; name: string } | null;
	members: FactoryMember[];
};

/** One member of a starter: everything a new member is created with. */
export type FactoryStarterMember = {
	role: 'lead' | 'member';
	name: string;
	instructions: string;
	responsibilities: string;
	/** As saved. It is resolved against the tenant's models at creation. */
	model_id: string;
	/** As saved. Tools the tenant lacks are dropped at creation. */
	allowed_tools: string[];
};

/** How a factory's rooms run; null means the built-in. */
export type FactoryRoomSettings = {
	conversation_prompt: string | null;
	turn_limit: number | null;
	listen: boolean;
};

/**
 * What a starter saves of a team: its members and room settings. No
 * conversations, runs or equipment.
 */
export type FactoryStarterContent = FactoryRoomSettings & {
	members: FactoryStarterMember[];
};

/** A saved team that new factories can be created from. */
export type FactoryStarter = FactoryStarterContent & {
	id: string;
	name: string;
	description: string;
	updated_at: string;
};

export type FactoryThread = {
	id: string;
	factory_id: string;
	subject: string;
	status: 'open' | 'archived';
	created_at: string;
};

/** One member of a new factory, with every default already resolved. */
export type FactoryMemberInput = {
	/** A preset ID or a saved agent to copy the member's agent from. */
	agent_id?: string;
	/**
	 * The member's agent written out in full, as a starter has it. It
	 * takes the place of `agent_id`.
	 */
	agent?: { name: string; instructions: string };
	role: 'lead' | 'member';
	responsibilities: string;
	model_id: string;
	allowed_tools?: readonly string[];
};

export type FactoryInput = {
	/**
	 * The factory's ID, when the caller chooses it: saving the same ID
	 * again changes nothing, so a run that creates a factory can be
	 * replayed. Without it the database makes one.
	 */
	id?: string;
	name: string;
	description: string;
	/** What "done" means and what was assumed; none without a brief. */
	brief?: WorkBrief | null;
	members: readonly FactoryMemberInput[];
	/** Room settings to start with; without them, the built-ins. */
	settings?: FactoryRoomSettings;
	/** The starter the team came from, recorded on the factory. */
	starter_id?: string;
};

/** One member as the team generator wrote it from the brief. */
export type TeamMemberDraft = {
	name: string;
	responsibilities: string;
	/** Standing instructions, sent with every turn. */
	instructions: string;
	/** Tool names; never more than the member may have. */
	tools: string[];
	/**
	 * The listed image this member's sandbox starts from. Absent or
	 * null: the instance's default image.
	 */
	sandbox_image?: string | null;
};

/** A team as the generator wrote it: the lead, then each specialist. */
export type TeamDraft = {
	lead: TeamMemberDraft;
	specialists: TeamMemberDraft[];
};

/** What a member is now, and the tools it may be given. */
export type TeamSeat = {
	name: string;
	responsibilities: string;
	instructions: string;
	/** The most this member may have; the generator can only narrow it. */
	tools: string[];
};

/** What the team generator works from, and is checked against. */
export type TeamSetupContext = {
	factory_name: string;
	/** What the team works on, as the person wrote it. */
	brief: string;
	lead: TeamSeat;
	/** The specialists the factory has now, in a fixed order. */
	specialists: TeamSeat[];
	/** The tools a specialist added beyond those may have. */
	added_tools: string[];
	min_specialists: number;
	max_specialists: number;
};

/**
 * Where writing a factory's team from its brief stands. `working`:
 * queued or running. `failed`: the team is as it was before; `error`
 * says why.
 */
export type FactoryTeamSetup = {
	id: string;
	/** Null when the run could not be queued. */
	run_id: string | null;
	status: 'working' | 'done' | 'failed';
	error: string | null;
	created_at: string;
};

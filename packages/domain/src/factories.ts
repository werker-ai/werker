import type { WorkBrief } from './agents.ts';

/**
 * How members talk in a room, unless a factory sets its own. The
 * runtime adds who the member is and who it can ask.
 */
export const factory_conversation_prompt = `You are a member of a small team working in a shared room. Everyone in the room is given every message in it.

- Prefer short, concise messages. Do not repeat what others have said.
- You were addressed, so contribute from your own responsibilities.
- Your final report for this turn is posted to the room as your message. Do not reply only to acknowledge, confirm or restate what is agreed; once it is settled, finish.
- Keep to limits the person set, such as plan only or no code: pass them on when you ask members, and do not write files or run tools that go past them.
- To get input or work from other members, call ask_members with the ids of members you can ask and one message, then finish. You get another turn once they have all replied.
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

/** A room member as the read-along check sees it. */
export type ListeningMember = {
	readonly name: string;
	readonly role: string;
	readonly responsibilities: string;
};

/**
 * What a member reads in a listening turn: the message that does not
 * address it, and who it does address.
 */
export type ListeningTurn = {
	readonly message: {
		readonly from: string;
		readonly content: string;
	};
	readonly member: ListeningMember;
	readonly addressed: readonly ListeningMember[];
};

/**
 * The most members besides the lead a one-team factory is given by a
 * change by asking, unless it already has more.
 */
export const factory_max_specialists = 4;

/**
 * The most teams a factory has. Each team has one lead (the factory
 * lead, when there is only one team) and at most
 * `factory_max_team_members` members besides it, so a factory has at
 * most 1 + 4 × 5 agents.
 */
export const factory_max_teams = 4;

/** The most members a team has besides its lead. */
export const factory_max_team_members = factory_max_specialists;

/**
 * What a new factory made without a starter asks of its starting team,
 * as a change by asking that is applied as soon as it is proposed.
 */
export const factory_fit_request =
	'Fit this team to the brief: give each member a name, responsibilities and instructions for this work, and add, remove or regroup members and teams as the work needs.';

/** What a factory's only team is called until someone renames it. */
export const factory_default_team_name = 'Team';

/**
 * A factory member's place: the factory lead (one per factory, in no
 * team), a team's lead (only when the factory has two or more teams;
 * with one, the factory lead leads it) or a member of a team.
 */
export type FactoryRole = 'lead' | 'team_lead' | 'member';

/** One team of a factory, in the order the factory shows them. */
export type FactoryTeam = {
	id: string;
	name: string;
	/** One line: what the team is for. Empty when it has none. */
	purpose: string;
	position: number;
};

export type FactoryMember = {
	id: string;
	agent_id: string;
	name: string;
	/** The member agent's standing instructions. */
	instructions: string;
	role: FactoryRole;
	/** The member's team; null only for the factory lead. */
	team_id: string | null;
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
	/** At least one, in order. */
	teams: FactoryTeam[];
	/** The members now: removed members are left out. */
	members: FactoryMember[];
	/**
	 * Members removed from the factory, kept so their messages and turns
	 * still show under their names. They take no new turns. Absent
	 * where a factory is made up rather than read (tests).
	 */
	former_members?: FactoryMember[];
	/**
	 * When what the factory says, its members or its teams last changed.
	 * Absent where a factory is made up rather than read (tests).
	 */
	updated_at?: string;
};

/** One team of a starter. Members name it by `name`. */
export type FactoryStarterTeam = {
	name: string;
	purpose: string;
};

/** One member of a starter: everything a new member is created with. */
export type FactoryStarterMember = {
	role: FactoryRole;
	/**
	 * The name of the member's team in the starter's `teams`. Absent
	 * means the first team; ignored for the factory lead.
	 */
	team?: string;
	name: string;
	instructions: string;
	responsibilities: string;
	/** As saved. It is resolved against the workspace's models at creation. */
	model_id: string;
	/** As saved. Tools the workspace lacks are dropped at creation. */
	allowed_tools: string[];
	/**
	 * Only in a factory's team as a change by asking reads it: the
	 * listed image the member's sandbox starts from, null for the
	 * default. A starter does not keep it.
	 */
	sandbox_image?: string | null;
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
	/** At least one, in order. */
	teams: FactoryStarterTeam[];
	members: FactoryStarterMember[];
};

/** A saved team that new factories can be created from. */
export type FactoryStarter = FactoryStarterContent & {
	id: string;
	name: string;
	description: string;
	/**
	 * The workspace's default team: what a new factory starts with when
	 * none is picked, and what a new member starts as. One per workspace.
	 */
	is_default: boolean;
	updated_at: string;
};

export type FactoryThread = {
	id: string;
	factory_id: string;
	subject: string;
	status: 'open' | 'archived';
	/**
	 * The team whose room this is; null for a room of the leads (the
	 * factory lead and the team leads), or one across teams.
	 */
	team_id: string | null;
	created_at: string;
};

/** One member of a new factory, with every default already resolved. */
export type FactoryMemberInput = {
	/** A saved agent to copy the member's agent from. */
	agent_id?: string;
	/**
	 * The member's agent written out in full, as a starter has it. It
	 * takes the place of `agent_id`.
	 */
	agent?: { name: string; instructions: string };
	role: FactoryRole;
	/**
	 * Index into `FactoryInput.teams` of the member's team. Absent means
	 * the first; ignored for the factory lead.
	 */
	team?: number;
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
	/**
	 * The factory's teams, in order. Absent or empty: one team called
	 * `factory_default_team_name`.
	 */
	teams?: readonly FactoryStarterTeam[];
	/** Room settings to start with; without them, the built-ins. */
	settings?: FactoryRoomSettings;
	/** The starter the team came from, recorded on the factory. */
	starter_id?: string;
};

/**
 * One member of a factory as an applied change leaves it, with every
 * field written out. `agent_id` is the member's agent, or null for a
 * new member, which gets an agent of its own.
 */
export type FactoryTeamPlanMember = {
	agent_id: string | null;
	role: FactoryRole;
	/** Index into the plan's teams; null only for the factory lead. */
	team: number | null;
	name: string;
	instructions: string;
	responsibilities: string;
	model_id: string;
	allowed_tools: string[];
	/** Null: the default image. */
	sandbox_image: string | null;
};

/**
 * A factory's team as a proposal leaves it, matched to the factory's
 * rows: each team by ID (null for a new one), every member, the agents
 * of the members it removes, and the room settings.
 */
export type FactoryTeamPlan = FactoryRoomSettings & {
	teams: { id: string | null; name: string; purpose: string }[];
	members: FactoryTeamPlanMember[];
	removed: string[];
};

/**
 * How a factory may use a workflow it attaches. `available`: the team
 * may use it. `required`: it is expected for the kind of work named on
 * the attachment.
 */
export type FactoryWorkflowRequirement = 'available' | 'required';

/**
 * A workflow attached to a factory, with the terms it is attached on.
 * The requirement belongs to the attachment, not the workflow, so two
 * factories can attach the same workflow differently.
 */
export type FactoryWorkflowAttachment = {
	id: string;
	factory_id: string;
	workflow_id: string;
	/** The attached workflow's name, as it reads in the factory. */
	workflow_name: string;
	requirement: FactoryWorkflowRequirement;
	/** The named kind of work a required workflow is for; empty otherwise. */
	kind_of_work: string;
	/** When it applies, in the person's words; empty for none. */
	applies_when: string;
	created_at: string;
};

/** A workflow to attach to a factory: one of the workspace's saved ones. */
export type FactoryWorkflowAttachmentInput = {
	workflow_id: string;
	requirement: FactoryWorkflowRequirement;
	/** The named kind of work; required for `required`, ignored for `available`. */
	kind_of_work?: string;
	/** When it applies; optional. */
	applies_when?: string;
};

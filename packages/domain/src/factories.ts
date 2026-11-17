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
};

export type Factory = {
	id: string;
	name: string;
	description: string;
	/** The factory's own conversation prompt; null means the built-in. */
	conversation_prompt: string | null;
	/** Turns one user message may set off; null means the built-in limit. */
	turn_limit: number | null;
	/** Whether members not addressed in a room read each message. */
	listen: boolean;
	members: FactoryMember[];
};

export type FactoryThread = {
	id: string;
	factory_id: string;
	subject: string;
	status: 'open' | 'archived';
	created_at: string;
};

export type FactoryInput = {
	name: string;
	description: string;
	members: readonly {
		agent_id: string;
		role: 'lead' | 'member';
		responsibilities: string;
		model_id: string;
		allowed_tools?: readonly string[];
	}[];
};

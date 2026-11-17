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

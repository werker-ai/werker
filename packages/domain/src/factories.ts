export const factory_presets = {
	'preset:lead': {
		role: 'lead',
		name: 'Factory lead',
		instructions:
			'Coordinate the work, clarify the request and report progress and results to the user.',
	},
	'preset:member': {
		role: 'member',
		name: 'Unassigned specialist',
		instructions:
			'Carry out the assigned work within your responsibilities and report your results clearly.',
	},
} as const;

export function factory_preset(id: string) {
	if (id === 'preset:lead') return factory_presets['preset:lead'];

	if (id === 'preset:member') return factory_presets['preset:member'];

	return undefined;
}

export type FactoryMember = {
	id: string;
	agent_id: string;
	name: string;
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

import type {
	Factory,
	FactoryMemberInput,
	FactoryStarterContent,
	FactoryStarterMember,
} from '@werkerai/domain';

/**
 * What a starter saves of a factory as it is now: each member's role,
 * name, instructions, responsibilities, model and allowed tools, and
 * the room settings. The lead comes first.
 */
export function starter_content(
	factory: Factory,
): FactoryStarterContent {
	const members = factory.members.map((member) => ({
		role: member.role,
		name: member.name,
		instructions: member.instructions,
		responsibilities: member.responsibilities,
		model_id: member.model_id,
		allowed_tools: [...member.allowed_tools],
	}));

	return {
		members: [
			...members.filter((member) => member.role === 'lead'),
			...members.filter((member) => member.role !== 'lead'),
		],
		conversation_prompt: factory.conversation_prompt,
		turn_limit: factory.turn_limit,
		listen: factory.listen,
	};
}

/** Why a starter's members cannot make a team; empty when they can. */
export function starter_problems(
	members: readonly FactoryStarterMember[],
): string[] {
	const problems: string[] = [];

	if (
		members.filter((member) => member.role === 'lead').length !== 1 ||
		members.length < 2
	)
		problems.push(
			'A starter needs one lead and at least one member.',
		);

	if (
		members.some(
			(member) =>
				!member.name.trim() ||
				!member.instructions.trim() ||
				!member.responsibilities.trim(),
		)
	)
		problems.push(
			'Each member of a starter needs a name, instructions and responsibilities.',
		);

	return problems;
}

/** What a tenant offers a new factory when it is created. */
export type StarterOffer = {
	/** IDs of the models a run in the tenant can use, in offered order. */
	readonly models: readonly string[];
	/** Names of the member tools the tenant's setup has. */
	readonly tools: readonly string[];
	/** A model picked for the whole team, instead of each member's own. */
	readonly model_id?: string;
};

/**
 * A starter's members as a new factory is given them. A starter can
 * outlive a model or a tool, so each member is checked against what
 * the tenant offers now:
 *
 * - a model the tenant no longer offers becomes the first it does, as
 *   a role preset's does (empty when it offers none);
 * - a tool the tenant does not have is dropped, never granted.
 */
export function resolve_starter_members(
	members: readonly FactoryStarterMember[],
	offer: StarterOffer,
): FactoryMemberInput[] {
	return members.map((member) => ({
		agent: { name: member.name, instructions: member.instructions },
		role: member.role,
		responsibilities: member.responsibilities,
		model_id:
			offer.model_id ||
			(offer.models.includes(member.model_id)
				? member.model_id
				: (offer.models[0] ?? '')),
		allowed_tools: [...new Set(member.allowed_tools)].filter((tool) =>
			offer.tools.includes(tool),
		),
	}));
}

/**
 * What a starter saved from a factory says it is for: the first
 * paragraph of the factory's description, as the factory page's
 * purpose line shows it. The rest (members, scope, deliverables) is
 * the factory's own brief, not the starter's.
 */
export function starter_purpose(description: string) {
	return (
		description
			.split(/\n\s*\n/)
			.map((part) => part.trim())
			.find(Boolean) ?? ''
	);
}

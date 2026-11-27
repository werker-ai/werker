import {
	factory_max_specialists,
	type FactoryStarterContent,
	type FactoryStarterMember,
} from '@werkerai/domain';
import { starter_problems } from '../factory-starters.ts';
import { team_limits } from '../factory-team.ts';
import { match_members } from './diff.ts';

/** What a proposal may give a member: decided when the change was asked. */
export type ProposalOffer = {
	/** IDs of the models the tenant offers. */
	readonly models: readonly string[];
	/** Names of the member tools the tenant has. */
	readonly tools: readonly string[];
};

/** The highest turn limit a proposal may set; a person can set more. */
export const most_proposed_turns = 100;

/** The longest conversation prompt a starter keeps, in characters. */
export const conversation_prompt_limit = 20_000;

/**
 * The model each proposed member may keep: its own when the tenant
 * offers it or it is the model the member it replaces has now (a
 * starter can outlive a model, and leaving it as it is is not a
 * change); otherwise none.
 */
function current_models(
	current: FactoryStarterContent,
	proposal: FactoryStarterContent,
) {
	const matches = match_members(current.members, proposal.members);

	return proposal.members.map(
		(_, index) => current.members[matches[index] ?? -1]?.model_id,
	);
}

/** Why one proposed member cannot be saved, as sentences the model can fix. */
function member_problems(
	member: FactoryStarterMember,
	unchanged_model: string | undefined,
	offer: ProposalOffer,
) {
	const who = member.name.trim() || `A ${member.role}`;
	const problems: string[] = [];

	for (const part of [
		'name',
		'responsibilities',
		'instructions',
	] as const)
		if (member[part].trim().length > team_limits[part])
			problems.push(
				`${who}'s ${part} is longer than ${team_limits[part]} characters.`,
			);

	if (
		member.model_id !== unchanged_model &&
		!offer.models.includes(member.model_id)
	)
		problems.push(
			`${who} cannot have model ${member.model_id || '(none)'}: choose from ${offer.models.join(', ') || 'the models the member has now'}.`,
		);

	const refused = [...new Set(member.allowed_tools)].filter(
		(tool) => !offer.tools.includes(tool),
	);

	if (refused.length)
		problems.push(
			`${who} cannot have ${refused.join(', ')}: ${
				offer.tools.length
					? `choose only from ${offer.tools.join(', ')}`
					: 'there are no tools to choose from, so give none'
			}.`,
		);

	return problems;
}

/** Why room settings cannot be saved; `most_turns` bounds the turn limit. */
export function starter_settings_problems(
	settings: Pick<
		FactoryStarterContent,
		'conversation_prompt' | 'turn_limit'
	>,
	most_turns = 2_147_483_647,
) {
	const problems: string[] = [];
	const limit = settings.turn_limit;

	if (
		limit !== null &&
		(!Number.isInteger(limit) || limit < 1 || limit > most_turns)
	)
		problems.push(
			`The turn limit must be a whole number from 1 to ${most_turns}, or null for the built-in.`,
		);

	if (
		(settings.conversation_prompt ?? '').length >
		conversation_prompt_limit
	)
		problems.push(
			`The conversation prompt is longer than ${conversation_prompt_limit} characters.`,
		);

	return problems;
}

/**
 * Why a proposed starter team cannot be saved, as sentences the model
 * can act on; empty when it can. It needs one lead and at least one
 * member, each with a name, instructions and responsibilities; at
 * most `factory_max_specialists` members besides the lead (or as many
 * as it has now); each member's model offered by the tenant or the one
 * it has now; tools only from those the tenant has; names different;
 * and a turn limit from 1 to `most_proposed_turns`.
 */
export function starter_proposal_problems(
	current: FactoryStarterContent,
	proposal: FactoryStarterContent,
	offer: ProposalOffer,
): string[] {
	const specialists = (content: FactoryStarterContent) =>
		content.members.filter((member) => member.role === 'member')
			.length;

	const most = Math.max(
		factory_max_specialists,
		specialists(current),
	);

	const models = current_models(current, proposal);

	const names = proposal.members
		.map((member) => member.name.trim().toLowerCase())
		.filter(Boolean);

	return [
		...starter_problems(proposal.members),
		...(specialists(proposal) > most
			? [`Give at most ${most} members besides the lead.`]
			: []),
		...(new Set(names).size === names.length
			? []
			: ['Give each member a different name.']),
		...proposal.members.flatMap((member, index) =>
			member_problems(member, models[index], offer),
		),
		...starter_settings_problems(proposal, most_proposed_turns),
	];
}

/**
 * A proposal as it is saved: text trimmed, each member's tools only
 * those the tenant has (each once), and a model the tenant does not
 * offer replaced by the one the member has now, else the first
 * offered. The same rules as `starter_proposal_problems`, applied by
 * filtering, so a tool or model is never granted by a caller that
 * skipped the check. The lead comes first.
 */
export function settle_starter_proposal(
	current: FactoryStarterContent,
	proposal: FactoryStarterContent,
	offer: ProposalOffer,
): FactoryStarterContent {
	const models = current_models(current, proposal);

	const members = proposal.members.map((member, index) => {
		const kept = models[index];

		const model_id =
			member.model_id === kept ||
			offer.models.includes(member.model_id)
				? member.model_id
				: (kept ?? offer.models[0] ?? member.model_id);

		return {
			role: member.role,
			name: member.name.trim(),
			instructions: member.instructions.trim(),
			responsibilities: member.responsibilities.trim(),
			model_id,
			allowed_tools: [...new Set(member.allowed_tools)].filter(
				(tool) => offer.tools.includes(tool),
			),
		};
	});

	const prompt = proposal.conversation_prompt?.trim() ?? '';

	return {
		members: [
			...members.filter((member) => member.role === 'lead'),
			...members.filter((member) => member.role !== 'lead'),
		],
		conversation_prompt: prompt || null,
		turn_limit:
			proposal.turn_limit === null
				? null
				: Math.min(
						Math.max(Math.round(proposal.turn_limit), 1),
						most_proposed_turns,
					),
		listen: proposal.listen,
	};
}

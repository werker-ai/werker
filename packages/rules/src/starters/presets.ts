import {
	factory_default_team_name,
	type FactoryPreset,
	type FactoryStarterContent,
	type FactoryStarterMember,
} from '@werkerai/domain';
import type { ProposalOffer } from './proposal.ts';

/**
 * The tenant's two role presets as the team of two a change by asking
 * works on: the lead, then the specialist. A preset's defaults are
 * resolved as a new factory resolves them: no model means the first
 * the tenant offers; no tools means none for a lead and every offered
 * tool for a specialist. One team; room settings are the built-ins.
 */
export function presets_content(
	presets: readonly FactoryPreset[],
	offer: ProposalOffer,
): FactoryStarterContent {
	const member = (
		role: FactoryPreset['role'],
	): FactoryStarterMember => {
		const preset = presets.find((item) => item.role === role);

		const tools =
			preset?.allowed_tools ?? (role === 'member' ? offer.tools : []);

		return {
			role,
			name: preset?.name ?? '',
			instructions: preset?.instructions ?? '',
			responsibilities: preset?.responsibilities ?? '',
			model_id: preset?.model_id ?? offer.models[0] ?? '',
			allowed_tools: offer.tools.filter((tool) =>
				tools.includes(tool),
			),
		};
	};

	return {
		teams: [{ name: factory_default_team_name, purpose: '' }],
		members: [member('lead'), member('member')],
		conversation_prompt: null,
		turn_limit: null,
		listen: true,
	};
}

/**
 * Why a proposed change to the presets cannot be saved: it must keep
 * one lead and one specialist, each with a name, instructions and
 * responsibilities. Models and tools are not the model's to change
 * here; `settle_preset_proposal` keeps them.
 */
export function preset_proposal_problems(
	proposal: FactoryStarterContent,
): string[] {
	const roles = proposal.members.map((member) => member.role);

	return [
		...(roles.length === 2 &&
		roles.includes('lead') &&
		roles.includes('member')
			? []
			: [
					'Keep exactly two members: the lead preset and the specialist preset.',
				]),
		...(proposal.members.some(
			(member) =>
				!member.name.trim() ||
				!member.instructions.trim() ||
				!member.responsibilities.trim(),
		)
			? [
					'Each preset needs a name, instructions and responsibilities.',
				]
			: []),
	];
}

/**
 * A proposed change to the presets as it is saved: each role's name,
 * instructions and responsibilities from the proposal (trimmed, the
 * current text where the proposal has none), and its model, tools and
 * the room settings as they are now. The lead comes first.
 */
export function settle_preset_proposal(
	current: FactoryStarterContent,
	proposal: FactoryStarterContent,
): FactoryStarterContent {
	return {
		...current,
		members: current.members.map((member) => {
			const proposed = proposal.members.find(
				(item) => item.role === member.role,
			);

			const text = (
				field: 'name' | 'instructions' | 'responsibilities',
			) => proposed?.[field].trim() || member[field];

			return {
				...member,
				name: text('name'),
				instructions: text('instructions'),
				responsibilities: text('responsibilities'),
			};
		}),
	};
}

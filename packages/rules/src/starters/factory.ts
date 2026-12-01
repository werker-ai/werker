import type {
	Factory,
	FactoryMember,
	FactoryStarterContent,
	FactoryTeamPlan,
	FactoryTeamPlanMember,
} from '@werkerai/domain';
import {
	starter_content,
	starter_teams,
} from '../factory-starters.ts';
import {
	picked_image,
	type OfferedImage,
} from '../sandbox-images.ts';
import { match_members } from './diff.ts';
import {
	settle_starter_proposal,
	type ProposalOffer,
} from './proposal.ts';
import { match_teams } from './team-diff.ts';

/**
 * A factory's team changed by asking, as a starter is: the factory's
 * team is read into a starter's content, the model proposes that
 * content as it would be after, and the proposal is matched back to
 * the factory's rows to be written (apps/site/src/content/docs/engineering/factory-rooms.md "Changing
 * the team by asking").
 */

/** The factory's members in the order its content lists them: lead first. */
function in_content_order(factory: Pick<Factory, 'members'>) {
	return [
		...factory.members.filter((member) => member.role === 'lead'),
		...factory.members.filter((member) => member.role !== 'lead'),
	];
}

/**
 * A factory's team as a change by asking reads it: what a starter
 * saved from it would hold, and each member's sandbox image.
 */
export function factory_content(
	factory: Factory,
): FactoryStarterContent {
	const content = starter_content(factory);
	const members = in_content_order(factory);

	return {
		...content,
		members: content.members.map((member, index) => ({
			...member,
			sandbox_image: members[index]?.sandbox_image ?? null,
		})),
	};
}

/**
 * Why the images a proposal names cannot be used, as sentences the
 * model can fix: only a listed image, and only for a member that has
 * the shell.
 */
export function factory_image_problems(
	proposal: FactoryStarterContent,
	images: readonly OfferedImage[],
): string[] {
	return proposal.members.flatMap((member) => {
		if (!member.sandbox_image) return [];

		const who = member.name.trim() || `A ${member.role}`;
		const { problem } = picked_image(member.sandbox_image, images);

		if (problem) return [`${who}: ${problem}`];

		return member.allowed_tools.includes('shell')
			? []
			: [
					`${who} has no shell, so it has no sandbox: leave its image out.`,
				];
	});
}

const key = (name: string) => name.trim().toLowerCase();

/**
 * A factory proposal as it is saved: settled as a starter's
 * (`settle_starter_proposal`), with each member's image kept only when
 * it is listed and the member has the shell. A member the proposal
 * gives no image keeps the one it has now.
 */
export function settle_factory_proposal(
	current: FactoryStarterContent,
	proposal: FactoryStarterContent,
	offer: ProposalOffer,
	images: readonly OfferedImage[],
): FactoryStarterContent {
	const settled = settle_starter_proposal(current, proposal, offer);
	const matches = match_members(current.members, proposal.members);

	const image_of = (name: string) => {
		const at = proposal.members.findIndex(
			(member) => key(member.name) === key(name),
		);

		const named = proposal.members[at]?.sandbox_image;

		if (named !== undefined) return picked_image(named, images).image;

		return current.members[matches[at] ?? -1]?.sandbox_image ?? null;
	};

	return {
		...settled,
		members: settled.members.map((member) => ({
			...member,
			sandbox_image: member.allowed_tools.includes('shell')
				? image_of(member.name)
				: null,
		})),
	};
}

/** One proposed member, written out for the factory. */
function plan_member(
	member: FactoryStarterContent['members'][number],
	was: FactoryMember | undefined,
	teams: readonly { name: string }[],
): FactoryTeamPlanMember {
	const team = teams.findIndex(
		(item) => key(item.name) === key(member.team ?? ''),
	);

	return {
		agent_id: was?.agent_id ?? null,
		role: member.role,
		team: member.role === 'lead' ? null : Math.max(0, team),
		name: member.name,
		instructions: member.instructions,
		responsibilities: member.responsibilities,
		model_id: member.model_id,
		allowed_tools: [...member.allowed_tools],
		sandbox_image: member.sandbox_image ?? null,
	};
}

/**
 * A settled proposal matched to the factory it changes: each team to
 * the factory's team it was (by name, then lead, then place) or none
 * for a new one; each member to the member it was (by name, then by
 * place within its role) or none for a new one; and the members it
 * leaves out, to be removed. The room settings are the proposal's.
 */
export function plan_factory_change(
	factory: Factory,
	proposal: FactoryStarterContent,
): FactoryTeamPlan {
	const current = factory_content(factory);
	const members = in_content_order(factory);
	const teams = starter_teams(proposal);
	const team_matches = match_teams(current, proposal);

	const member_matches = match_members(
		current.members,
		proposal.members,
	);

	const kept = new Set(
		member_matches.flatMap((at) => (at >= 0 ? [at] : [])),
	);

	return {
		teams: teams.map((team, index) => ({
			id: factory.teams[team_matches[index] ?? -1]?.id ?? null,
			name: team.name,
			purpose: team.purpose,
		})),
		members: proposal.members.map((member, index) =>
			plan_member(
				member,
				members[member_matches[index] ?? -1],
				teams,
			),
		),
		removed: members.flatMap((member, index) =>
			kept.has(index) ? [] : [member.agent_id],
		),
		conversation_prompt: proposal.conversation_prompt,
		turn_limit: proposal.turn_limit,
		listen: proposal.listen,
	};
}

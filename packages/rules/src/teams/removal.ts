import { team_plan_problems } from './limits.ts';
import type { ShapeMember } from './shape.ts';

/**
 * Why a member cannot be removed from a factory, as a sentence the
 * person reads; null when it can. A lead is not removed: another
 * member is made the lead first. The team left behind must still
 * stand (`team_plan_problems`), so a team keeps a member besides its
 * lead. Whether the team is working is the database's to check.
 */
export function removal_refusal(
	shape: {
		readonly teams: readonly {
			readonly id: string;
			readonly name: string;
			readonly purpose?: string;
		}[];
		readonly members: readonly ShapeMember[];
	},
	agent_id: string,
): string | null {
	const member = shape.members.find(
		(item) => item.agent_id === agent_id,
	);

	if (!member) return 'That member is not in this factory.';

	if (member.role === 'lead')
		return `${member.name} leads the factory. Make another member the factory lead first.`;

	if (member.role === 'team_lead')
		return `${member.name} leads a team. Make another member its lead first.`;

	const team_name = (team_id: string | null) =>
		shape.teams.find((team) => team.id === team_id)?.name;

	const [problem] = team_plan_problems({
		teams: shape.teams.map((team) => ({
			name: team.name,
			purpose: team.purpose ?? '',
		})),
		members: shape.members
			.filter((item) => item.agent_id !== agent_id)
			.map((item) => ({
				name: item.name,
				role: item.role,
				team: team_name(item.team_id),
			})),
	});

	return problem
		? `${member.name} cannot be removed: ${problem}`
		: null;
}

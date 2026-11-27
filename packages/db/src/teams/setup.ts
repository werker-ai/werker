import {
	factory_default_team_name,
	type FactoryMember,
	type FactoryTeam,
	type TeamDraft,
	type TeamMemberDraft,
} from '@werkerai/domain';
import type { Queryable } from '../client.ts';

/**
 * Writing a team setup's teams and members (`apply_team_setup` in
 * `../factory-team.ts`). The members besides the factory lead take the
 * factory's places in order: one team's specialists, or each team's
 * lead and then its members, team by team.
 */

/** One member of a written team besides the factory lead, in its place. */
export type WrittenPlace = {
	member: TeamMemberDraft;
	role: 'team_lead' | 'member';
	/** Its team's index in the written teams. */
	team: number;
};

/** The places of a written team, as `draft_places` in @werkerai/rules gives them. */
export function written_places(team: TeamDraft): WrittenPlace[] {
	if (!team.teams?.length)
		return team.specialists.map((member) => ({
			member,
			role: 'member',
			team: 0,
		}));

	return team.teams.flatMap((item, index) => [
		{ member: item.lead, role: 'team_lead' as const, team: index },
		...item.members.map((member) => ({
			member,
			role: 'member' as const,
			team: index,
		})),
	]);
}

/** A factory's teams now, in order. */
export async function teams_now(
	client: Queryable,
	factory_id: string,
) {
	const { rows } = await client.query<FactoryTeam>(
		`SELECT id, name, purpose, position FROM factory_teams
		 WHERE factory_id = $1 ORDER BY position, id`,
		[factory_id],
	);

	return rows;
}

const key = (name: string) => name.trim().toLowerCase();

/**
 * Which team now each written team becomes: the one with its name, or
 * else the next unused one in order; null for a new team.
 */
function matched_teams(
	now: readonly FactoryTeam[],
	wanted: readonly { name: string }[],
) {
	const used = new Set<string>();

	const by_name = wanted.map((team) => {
		const found = now.find(
			(item) =>
				!used.has(item.id) && key(item.name) === key(team.name),
		);

		if (found) used.add(found.id);

		return found ?? null;
	});

	return by_name.map((found) => {
		if (found) return found;

		const next = now.find((item) => !used.has(item.id)) ?? null;

		if (next) used.add(next.id);

		return next;
	});
}

/**
 * Saves the written teams: renamed, re-purposed and reordered in place,
 * new ones added. With one team the factory keeps its first, as it is
 * named. Returns each written team's ID and the IDs of the teams now
 * that are no longer wanted, to delete once no member is in them.
 */
export async function write_teams(
	client: Queryable,
	tenant_id: string,
	factory_id: string,
	team: TeamDraft,
) {
	const now = await teams_now(client, factory_id);

	const wanted = team.teams?.length
		? team.teams
		: [now[0] ?? { name: factory_default_team_name, purpose: '' }];

	const matched = matched_teams(now, wanted);
	const ids: string[] = [];

	for (const [position, item] of wanted.entries()) {
		const found = matched[position];

		if (found) {
			await client.query(
				`UPDATE factory_teams SET name = $2, purpose = $3, position = $4
				 WHERE id = $1`,
				[found.id, item.name.trim(), item.purpose.trim(), position],
			);
			ids.push(found.id);
			continue;
		}

		const inserted = await client.query<{ id: string }>(
			`INSERT INTO factory_teams (tenant_id, factory_id, name, purpose, position)
			 VALUES ($1, $2, $3, $4, $5) RETURNING id`,
			[
				tenant_id,
				factory_id,
				item.name.trim(),
				item.purpose.trim(),
				position,
			],
		);

		ids.push(inserted.rows[0]!.id);
	}

	return {
		ids,
		unused: now
			.filter((item) => !ids.includes(item.id))
			.map((item) => item.id),
	};
}

/** Rewrites one existing member as the generator wrote it, in its place. */
export async function rewrite_member(
	client: Queryable,
	member: FactoryMember,
	written: TeamMemberDraft,
	/** Its role and team; absent for the factory lead. */
	place?: { role: 'team_lead' | 'member'; team_id: string },
) {
	await client.query(
		`UPDATE agents SET name = $2, instructions = $3, updated_at = now()
		 WHERE id = $1`,
		[member.agent_id, written.name, written.instructions],
	);

	// A procedure worked out for the old role may no longer fit.
	if (member.instructions !== written.instructions)
		await client.query(
			`UPDATE agent_equipment
			 SET status = 'stale', stale_reason = 'agent edited'
			 WHERE agent_id = $1 AND status = 'active'`,
			[member.agent_id],
		);

	await client.query(
		`UPDATE factory_members
		 SET responsibilities = $2, allowed_tools = $3, sandbox_image = $4,
		     role = coalesce($5, role), team_id = coalesce($6, team_id)
		 WHERE id = $1`,
		[
			member.id,
			written.responsibilities,
			// Only ever narrowed from what the member has.
			written.tools.filter((tool) =>
				member.allowed_tools.includes(tool),
			),
			written.sandbox_image ?? null,
			place?.role ?? null,
			place?.team_id ?? null,
		],
	);
}

/** Adds a member the generator wrote beyond those the factory had. */
export async function add_member(
	client: Queryable,
	tenant_id: string,
	factory_id: string,
	written: TeamMemberDraft,
	model_id: string,
	place: { role: 'team_lead' | 'member'; team_id: string },
) {
	const agent = await client.query<{ id: string }>(
		`INSERT INTO agents (tenant_id, name, instructions, task)
		 VALUES ($1, $2, $3, '') RETURNING id`,
		[tenant_id, written.name, written.instructions],
	);

	await client.query(
		`INSERT INTO factory_members (tenant_id, factory_id, agent_id, role, team_id, responsibilities, model_id, allowed_tools, sandbox_image)
		 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
		[
			tenant_id,
			factory_id,
			agent.rows[0]!.id,
			place.role,
			place.team_id,
			written.responsibilities,
			model_id,
			written.tools,
			written.sandbox_image ?? null,
		],
	);
}

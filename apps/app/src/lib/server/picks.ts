import { has_permission } from '@werkerai/core';
import type { Membership, RunPicksInput } from '@werkerai/domain';

/**
 * Which kinds of thing a member's role may mention on /new: a
 * connection needs to be visible to them, saved work has to be theirs
 * to run, a project theirs to open, and a starter needs them to be
 * able to create a factory.
 */
export function mention_rights(membership: Membership) {
	const may = (
		...permissions: Parameters<typeof has_permission>[1][]
	) =>
		permissions.every((permission) =>
			has_permission(membership, permission),
		);

	return {
		connections: may('view:connection'),
		agents: may('view:agent', 'run:agent'),
		workflows: may('view:workflow', 'run:workflow'),
		projects: may('view:run'),
		// A starter makes a factory, as the new factory dialog does.
		starters: may('view:agent', 'create:agent'),
	};
}

/**
 * The kinds of thing among `picks` the member's role may not mention;
 * empty when they may send them all.
 */
export function refused_picks(
	membership: Membership,
	picks: RunPicksInput,
) {
	const rights = mention_rights(membership);

	const sent = {
		connections: !!picks.connection_ids?.length,
		agents: !!picks.agent_ids?.length,
		workflows: !!picks.workflow_ids?.length,
		projects: !!picks.project_id,
		starters: !!picks.starter_id,
	};

	return (
		[
			'connections',
			'agents',
			'workflows',
			'projects',
			'starters',
		] as const
	).filter((kind) => sent[kind] && !rights[kind]);
}

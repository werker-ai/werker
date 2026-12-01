import { list_pickable, read_picks } from '@werkerai/db';
import {
	most_picks,
	type RunPicks,
	type RunPicksInput,
} from '@werkerai/domain';
import {
	is_search_service,
	schedule_problems,
} from '@werkerai/rules';
import type { Database } from './database.ts';
import { is_id } from './ids.ts';

/**
 * What a description on /new can mention with `@`: the workspace's
 * connected services (`search` marks one that searches the web, which
 * a mention prefers and does not require), the saved agents that run
 * by themselves, the saved workflows, the projects and the starters
 * a team can be made from.
 */
export async function list_mentionable(
	db: Database,
	workspace_id: string,
) {
	const { connections, ...rest } = await list_pickable(
		db,
		workspace_id,
	);

	return {
		...rest,
		connections: connections.map((connection) => ({
			id: connection.id,
			name: connection.name,
			adapter: connection.adapter,
			search: is_search_service(connection),
		})),
	};
}

/** The IDs picked of one kind, once each; throws when one is not an ID. */
function picked_ids(
	ids: readonly string[] | undefined,
	what: string,
) {
	const unique = [...new Set(ids ?? [])];

	if (unique.length > most_picks)
		throw new TypeError(`Mention at most ${most_picks} ${what}.`);

	if (!unique.every(is_id))
		throw new TypeError(`One of the ${what} mentioned is not known.`);

	return unique;
}

const named = (items: readonly { id: string; name: string }[]) =>
	items.map(({ id, name }) => ({ id, name }));

/**
 * Throws when a team is asked for, by `/factory` or a starter, with
 * something a team cannot take, or a starter with another kind.
 */
function refuse_for_a_team(picks: RunPicks) {
	if (picks.starter && picks.kind && picks.kind !== 'factory')
		throw new TypeError(
			'A starter makes a team. Remove the starter or /agent and /workflow.',
		);

	if (
		(picks.kind === 'factory' || picks.starter) &&
		(picks.project ||
			picks.agents.length ||
			picks.workflows.length ||
			picks.schedule)
	)
		throw new TypeError(
			picks.starter
				? 'A team made from a starter cannot be given a project, a saved agent or workflow, or a schedule. Remove the starter or those.'
				: 'A team cannot be given a project, a saved agent or workflow, or a schedule. Remove /factory or those.',
		);
}

/**
 * Checks what a person picked beside a description against what the
 * workspace has, and returns it as it is kept on the run; null when they
 * picked nothing. Throws a TypeError for anything the workspace does not
 * have, a schedule Werker cannot run, or a team asked for with
 * something a team cannot take. `time_zone` is the person's, for the
 * schedule.
 */
export async function resolve_picks(
	db: Database,
	workspace_id: string,
	input: RunPicksInput | undefined,
	time_zone: string | null,
): Promise<RunPicks | null> {
	if (!input) return null;

	const ids = {
		connection_ids: picked_ids(input.connection_ids, 'connections'),
		agent_ids: picked_ids(input.agent_ids, 'agents'),
		workflow_ids: picked_ids(input.workflow_ids, 'workflows'),
		project_id: input.project_id ?? null,
		starter_id: input.starter_id ?? null,
	};

	if (ids.project_id && !is_id(ids.project_id))
		throw new TypeError('The project mentioned is not known.');

	if (ids.starter_id && !is_id(ids.starter_id))
		throw new TypeError('The starter mentioned is not known.');

	const found = await read_picks(db, workspace_id, ids);

	if (found.connections.length !== ids.connection_ids.length)
		throw new TypeError(
			'A connection mentioned is no longer connected. Remove it and try again.',
		);

	if (found.agents.length !== ids.agent_ids.length)
		throw new TypeError(
			'An agent mentioned cannot be used: it was removed, or it is a member of a factory.',
		);

	if (found.workflows.length !== ids.workflow_ids.length)
		throw new TypeError('A workflow mentioned no longer exists.');

	if (ids.project_id && !found.project)
		throw new TypeError('The project mentioned no longer exists.');

	if (ids.starter_id && !found.starter)
		throw new TypeError('The starter mentioned no longer exists.');

	const schedule = input.schedule
		? { ...input.schedule, time_zone: time_zone ?? 'UTC' }
		: null;

	const problems = schedule ? schedule_problems(schedule) : [];

	if (problems.length) throw new TypeError(problems.join(' '));

	const picks: RunPicks = {
		connections: found.connections.map((connection) => ({
			id: connection.id,
			name: connection.name,
			search: is_search_service(connection),
		})),
		agents: named(found.agents),
		workflows: named(found.workflows),
		project: found.project && {
			id: found.project.id,
			name: found.project.name,
		},
		starter: found.starter && {
			id: found.starter.id,
			name: found.starter.name,
		},
		kind: input.kind ?? null,
		now: !!input.now,
		schedule,
	};

	refuse_for_a_team(picks);

	const empty =
		!picks.connections.length &&
		!picks.agents.length &&
		!picks.workflows.length &&
		!picks.project &&
		!picks.starter &&
		!picks.kind &&
		!picks.now &&
		!picks.schedule;

	return empty ? null : picks;
}

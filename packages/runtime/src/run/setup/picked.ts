import {
	get_factory_starter,
	read_picks,
	type RunForExecution,
} from '@werkerai/db';
import type { Shaping } from '@werkerai/domain';
import { is_search_service, type PickedFacts } from '@werkerai/rules';
import type { RunScope } from '../scope.ts';

/**
 * What the person picked beside the description (`runs.picks`), as
 * the planner is told it. Everything is read again by ID as the
 * workspace has it now: a renamed agent has its new name, and something
 * removed since the run was queued is left out. Undefined for a run
 * with no picks, or one that plans nothing.
 */
export async function run_picked(
	{ db, workspace_id }: Pick<RunScope, 'db' | 'workspace_id'>,
	run: Pick<RunForExecution, 'generate' | 'picks' | 'project_id'>,
): Promise<PickedFacts | undefined> {
	const { picks } = run;

	if (!run.generate || !picks) return undefined;

	const [found, starter] = await Promise.all([
		read_picks(db, workspace_id, {
			connection_ids: picks.connections.map((item) => item.id),
			agent_ids: picks.agents.map((item) => item.id),
			workflow_ids: picks.workflows.map((item) => item.id),
			// The column, not the copy in picks: it is cleared with the project.
			project_id: run.project_id,
			// Read whole below: the planner is told who is on its team.
			starter_id: null,
		}),
		// Runs queued before starters could be picked have none.
		picks.starter
			? get_factory_starter(db, workspace_id, picks.starter.id)
			: undefined,
	]);

	return {
		connections: found.connections.map((connection) => ({
			id: connection.id,
			name: connection.name,
			search: is_search_service(connection),
		})),
		agents: found.agents.map(({ name, instructions }) => ({
			name,
			instructions,
		})),
		workflows: found.workflows.map(({ name, steps }) => ({
			name,
			steps,
		})),
		project: found.project && {
			name: found.project.name,
			file_count: found.project.file_count,
		},
		starter: starter
			? {
					name: starter.name,
					teams: starter.teams,
					members: starter.members.map((member) => ({
						role: member.role,
						team: member.team,
						name: member.name,
						responsibilities: member.responsibilities,
					})),
				}
			: null,
		kind: picks.kind,
		schedule: picks.schedule,
	};
}

/**
 * Where shaping stands for a run the person started with `/now`: they
 * have said to start, as "just do it now" says later, whatever
 * creation stopped for since.
 */
export function started_now(
	run: Pick<RunForExecution, 'picks'>,
	shaping: Shaping | undefined,
): Shaping | undefined {
	if (!run.picks?.now || shaping?.decision) return shaping;

	return {
		kind: shaping?.kind ?? run.picks.kind,
		rounds: shaping?.rounds ?? 0,
		...shaping,
		decision: 'start',
	};
}

import type { Project, ProjectSave } from '@werkerai/domain';
import type { Db, Queryable } from './client/client.ts';

type ProjectRow = Omit<Project, 'owner'> & {
	owner_kind: 'workflow' | 'agent' | 'factory' | 'run' | null;
	owner_id: string | null;
	owner_name: string | null;
};

const select = `SELECT p.id, p.name, p.head, p.file_count, p.size::float8 AS size,
	p.created_at::text, p.updated_at::text,
	CASE WHEN f.id IS NOT NULL THEN 'factory'
	     WHEN w.id IS NOT NULL THEN 'workflow'
	     WHEN a.id IS NOT NULL THEN 'agent'
	     WHEN p.run_id IS NOT NULL THEN 'run' END AS owner_kind,
	coalesce(f.id, w.id, a.id, p.run_id) AS owner_id,
	coalesce(f.name, w.name, a.name, p.name) AS owner_name
 FROM projects p
 LEFT JOIN factories f ON f.id = p.factory_id
 LEFT JOIN workflows w ON w.id = p.workflow_id
 LEFT JOIN agents a ON a.id = p.agent_id`;

function as_project({
	owner_kind,
	owner_id,
	owner_name,
	...project
}: ProjectRow): Project {
	return {
		...project,
		owner:
			owner_kind && owner_id
				? { kind: owner_kind, id: owner_id, name: owner_name ?? '' }
				: null,
	};
}

/** A workspace's projects, the most recently saved first. */
export function list_projects(
	db: Db,
	workspace_id: string,
): Promise<Project[]> {
	return db.with_workspace(workspace_id, async (client) => {
		const { rows } = await client.query<ProjectRow>(
			`${select} ORDER BY p.updated_at DESC, p.id`,
		);

		return rows.map(as_project);
	});
}

export function get_project(
	db: Db,
	workspace_id: string,
	project_id: string,
): Promise<Project | undefined> {
	return db.with_workspace(workspace_id, async (client) => {
		const { rows } = await client.query<ProjectRow>(
			`${select} WHERE p.id = $1`,
			[project_id],
		);

		return rows[0] && as_project(rows[0]);
	});
}

/** A project's saved versions, the newest first. */
export function list_project_saves(
	db: Db,
	workspace_id: string,
	project_id: string,
): Promise<ProjectSave[]> {
	return db.with_workspace(workspace_id, async (client) => {
		const { rows } = await client.query<ProjectSave>(
			`SELECT id, run_id, commit_id, summary, file_count,
			        size::float8 AS size, created_at::text
			 FROM project_saves WHERE project_id = $1
			 ORDER BY created_at DESC, id LIMIT 200`,
			[project_id],
		);

		return rows;
	});
}

/**
 * What a run works for, the one that owns its project, first match
 * first: the project the person said to work in; its factory when it
 * is a member's turn; the project picked for the run that made its
 * saved workflow or agent; else that workflow, else that agent, else
 * the run itself, named after what it was asked. `column` is `id`
 * when the project is a picked one, which already exists.
 */
export async function run_owner(client: Queryable, run_id: string) {
	const { rows } = await client.query<{
		column:
			| 'id'
			| 'factory_id'
			| 'workflow_id'
			| 'agent_id'
			| 'run_id';
		id: string;
		name: string;
	}>(
		`SELECT o.column, o.id, o.name FROM (
		 SELECT 0 AS rank, 'id' AS column, p.id, p.name
		 FROM runs r JOIN projects p ON p.id = r.project_id
		 WHERE r.id = $1
		 UNION ALL
		 SELECT 1, 'factory_id', f.id, f.name
		 FROM factory_turns t JOIN factories f ON f.id = t.factory_id
		 WHERE t.run_id = $1
		 UNION ALL
		 SELECT 2, 'id', p.id, p.name
		 FROM runs r JOIN workflows w ON w.id = r.workflow_id
		 JOIN runs made ON made.id = w.source_run_id
		 JOIN projects p ON p.id = made.project_id
		 WHERE r.id = $1
		 UNION ALL
		 SELECT 3, 'workflow_id', w.id, w.name
		 FROM runs r JOIN workflows w ON w.id = r.workflow_id
		 WHERE r.id = $1
		 UNION ALL
		 SELECT 4, 'id', p.id, p.name
		 FROM runs r JOIN agents a ON a.id = r.agent_id
		 JOIN runs made ON made.id = a.source_run_id
		 JOIN projects p ON p.id = made.project_id
		 WHERE r.id = $1
		 UNION ALL
		 SELECT 5, 'agent_id', a.id, a.name
		 FROM runs r JOIN agents a ON a.id = r.agent_id
		 WHERE r.id = $1
		 UNION ALL
		 SELECT 6, 'run_id', r.id, coalesce(nullif(left(btrim(
		   regexp_replace(r.instructions, '\\s+', ' ', 'g')), 80), ''), 'Run')
		 FROM runs r WHERE r.id = $1
		 ) o ORDER BY o.rank LIMIT 1`,
		[run_id],
	);

	return rows[0];
}

/** The project a run works in, and its newest version. */
export type RunProject = { id: string; head: string | null };

/**
 * The project a run works in, without making one: undefined when what
 * the run works for has saved nothing yet.
 */
export function find_run_project(
	db: Db,
	workspace_id: string,
	run_id: string,
): Promise<RunProject | undefined> {
	return db.with_workspace(workspace_id, async (client) => {
		const owner = await run_owner(client, run_id);

		if (!owner) return undefined;

		const { rows } = await client.query<RunProject>(
			`SELECT id, head FROM projects WHERE ${owner.column} = $1`,
			[owner.id],
		);

		return rows[0];
	});
}

/**
 * The project a run saves into, made on its first save and named
 * after what the run works for. Undefined for a run that works for
 * nothing that keeps a project.
 */
export function ensure_run_project(
	db: Db,
	workspace_id: string,
	run_id: string,
): Promise<RunProject | undefined> {
	return db.with_workspace(workspace_id, async (client) => {
		const owner = await run_owner(client, run_id);

		if (!owner) return undefined;

		// A picked project is there already; nothing is made.
		if (owner.column === 'id') {
			const { rows } = await client.query<RunProject>(
				'SELECT id, head FROM projects WHERE id = $1',
				[owner.id],
			);

			return rows[0];
		}

		// Two runs of one workflow may both be first: one row wins.
		const { rows } = await client.query<RunProject>(
			`INSERT INTO projects (workspace_id, name, ${owner.column})
			 VALUES ($1, $2, $3)
			 ON CONFLICT (${owner.column}) WHERE ${owner.column} IS NOT NULL
			 DO UPDATE SET name = projects.name
			 RETURNING id, head`,
			[workspace_id, owner.name, owner.id],
		);

		return rows[0];
	});
}

/**
 * Records the version a run saved and makes it the project's newest.
 * `parent` is the version the run built on: a save built on an older
 * version than the newest is refused (false), so one run cannot
 * silently undo another's.
 */
export function record_project_save(
	db: Db,
	workspace_id: string,
	save: {
		project_id: string;
		run_id: string;
		parent: string | null;
		commit_id: string;
		summary: string;
		file_count: number;
		size: number;
	},
): Promise<boolean> {
	return db.with_workspace(workspace_id, async (client) => {
		const moved = await client.query(
			`UPDATE projects
			 SET head = $2, file_count = $3, size = $4, updated_at = now()
			 WHERE id = $1 AND head IS NOT DISTINCT FROM $5`,
			[
				save.project_id,
				save.commit_id,
				save.file_count,
				save.size,
				save.parent,
			],
		);

		if (!moved.rowCount) return false;

		await client.query(
			`INSERT INTO project_saves (workspace_id, project_id, run_id, commit_id, summary, file_count, size)
			 VALUES ($1, $2, $3, $4, $5, $6, $7)`,
			[
				workspace_id,
				save.project_id,
				save.run_id,
				save.commit_id,
				save.summary,
				save.file_count,
				save.size,
			],
		);

		return true;
	});
}

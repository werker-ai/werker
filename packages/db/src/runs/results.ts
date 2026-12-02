import type {
	RunFile,
	StepAccount,
	StepResult,
	StepStatus,
} from '@werkerai/domain';
import type { Db } from '../client/client.ts';

/**
 * A file a step named in its result: where it was in the sandbox, and
 * the version of the run's project that holds it.
 */
export type StepFileInput = {
	path: string;
	name: string;
	media_type: string;
	size: number;
	project_id: string;
	commit_id: string;
};

/**
 * Records how a step ended and the files it produced. Repeatable: a
 * second report for the same step (a replay after a restart) replaces
 * the first, files included.
 */
export function save_step_report(
	db: Db,
	workspace_id: string,
	run_id: string,
	report: {
		resume: number;
		position: number;
		name: string;
		status: StepStatus;
		summary: string;
		reason: string | null;
		/** What it checked, assumed and worked around; null for none. */
		account?: StepAccount | null;
		files: readonly StepFileInput[];
	},
) {
	return db.with_workspace(workspace_id, async (client) => {
		const key = [run_id, report.resume, report.position];
		await client.query(
			`DELETE FROM step_files
			 WHERE run_id = $1 AND resume = $2 AND position = $3`,
			key,
		);
		await client.query(
			`INSERT INTO run_steps
			   (run_id, resume, position, workspace_id, name, status, summary,
			    reason, account)
			 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
			 ON CONFLICT (run_id, resume, position) DO UPDATE
			 SET name = EXCLUDED.name, status = EXCLUDED.status,
			     summary = EXCLUDED.summary, reason = EXCLUDED.reason,
			     account = EXCLUDED.account, reported_at = now()`,
			[
				...key,
				workspace_id,
				report.name,
				report.status,
				report.summary,
				report.reason,
				report.account ?? null,
			],
		);

		for (const file of report.files) {
			await client.query(
				`INSERT INTO step_files
				   (run_id, workspace_id, resume, position, path, name,
				    media_type, size, project_id, commit_id)
				 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
				[
					run_id,
					workspace_id,
					report.resume,
					report.position,
					file.path,
					file.name,
					file.media_type,
					file.size,
					file.project_id,
					file.commit_id,
				],
			);
		}
	});
}

/** A step's report, if it has made one, without its files. */
export function load_step_report(
	db: Db,
	workspace_id: string,
	run_id: string,
	resume: number,
	position: number,
) {
	return db.with_workspace(workspace_id, async (client) => {
		const { rows } = await client.query<{
			status: StepStatus;
			summary: string;
			reason: string | null;
			account: StepAccount | null;
			paths: string[];
		}>(
			`SELECT s.status, s.summary, s.reason, s.account,
			        coalesce(array_agg(f.path ORDER BY f.created_at)
			                 FILTER (WHERE f.id IS NOT NULL), '{}') AS paths
			 FROM run_steps s
			 LEFT JOIN step_files f ON f.run_id = s.run_id
			  AND f.resume = s.resume AND f.position = s.position
			 WHERE s.run_id = $1 AND s.resume = $2 AND s.position = $3
			 GROUP BY s.status, s.summary, s.reason, s.account`,
			[run_id, resume, position],
		);

		return rows[0];
	});
}

/** Every step report of a run, oldest first, each with its files. */
export function list_step_results(
	db: Db,
	workspace_id: string,
	run_id: string,
) {
	return db.with_workspace(workspace_id, async (client) => {
		const steps = await client.query<Omit<StepResult, 'files'>>(
			`SELECT position, resume, name, status, summary, reason, account
			 FROM run_steps WHERE run_id = $1
			 ORDER BY resume, position`,
			[run_id],
		);

		const files = await client.query<RunFile>(
			`SELECT id, position, resume, path, name, media_type,
			        size::float8 AS size
			 FROM step_files WHERE run_id = $1 ORDER BY created_at, path`,
			[run_id],
		);

		return steps.rows.map((step): StepResult => ({
			...step,
			files: files.rows.filter(
				(file) =>
					file.position === step.position &&
					file.resume === step.resume,
			),
		}));
	});
}

/**
 * One of a run's files and where its content is: the project and the
 * version that hold it. Undefined if absent.
 */
export function get_run_file(
	db: Db,
	workspace_id: string,
	run_id: string,
	file_id: string,
) {
	return db.with_workspace(workspace_id, async (client) => {
		const { rows } = await client.query<
			RunFile & { project_id: string; commit_id: string }
		>(
			`SELECT id, position, resume, path, name, media_type,
			        size::float8 AS size, project_id, commit_id
			 FROM step_files WHERE run_id = $1 AND id = $2`,
			[run_id, file_id],
		);

		return rows[0];
	});
}

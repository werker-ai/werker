import type {
	ListQuery,
	RunFile,
	StepAccount,
	StepResult,
	StepStatus,
	TenantFile,
} from '@werkerai/domain';
import type { Db } from './client.ts';
import { read_list_page } from './list-page.ts';

/** A file to keep from a step, read out of the sandbox. */
export type StepFileInput = {
	path: string;
	name: string;
	media_type: string;
	content: Buffer;
};

/**
 * Records how a step ended and the files it produced. Repeatable: a
 * second report for the same step (a replay after a restart) replaces
 * the first, files included.
 */
export function save_step_report(
	db: Db,
	tenant_id: string,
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
	return db.with_tenant(tenant_id, async (client) => {
		const key = [run_id, report.resume, report.position];
		await client.query(
			`DELETE FROM run_files
			 WHERE run_id = $1 AND resume = $2 AND position = $3`,
			key,
		);
		await client.query(
			`INSERT INTO run_steps
			   (run_id, resume, position, tenant_id, name, status, summary,
			    reason, account)
			 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
			 ON CONFLICT (run_id, resume, position) DO UPDATE
			 SET name = EXCLUDED.name, status = EXCLUDED.status,
			     summary = EXCLUDED.summary, reason = EXCLUDED.reason,
			     account = EXCLUDED.account, reported_at = now()`,
			[
				...key,
				tenant_id,
				report.name,
				report.status,
				report.summary,
				report.reason,
				report.account ?? null,
			],
		);

		for (const file of report.files) {
			await client.query(
				`INSERT INTO run_files
				   (run_id, tenant_id, resume, position, path, name,
				    media_type, size, content)
				 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
				[
					run_id,
					tenant_id,
					report.resume,
					report.position,
					file.path,
					file.name,
					file.media_type,
					file.content.length,
					file.content,
				],
			);
		}
	});
}

/** A step's report, if it has made one, without its files. */
export function load_step_report(
	db: Db,
	tenant_id: string,
	run_id: string,
	resume: number,
	position: number,
) {
	return db.with_tenant(tenant_id, async (client) => {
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
			 LEFT JOIN run_files f ON f.run_id = s.run_id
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
	tenant_id: string,
	run_id: string,
) {
	return db.with_tenant(tenant_id, async (client) => {
		const steps = await client.query<Omit<StepResult, 'files'>>(
			`SELECT position, resume, name, status, summary, reason, account
			 FROM run_steps WHERE run_id = $1
			 ORDER BY resume, position`,
			[run_id],
		);

		const files = await client.query<RunFile>(
			`SELECT id, position, resume, path, name, media_type, size
			 FROM run_files WHERE run_id = $1 ORDER BY created_at, path`,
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
 * One page of the tenant's files from every run, newest first unless
 * sorted, each with the run and step that made it. The search looks in
 * a file's name, path and type, its run's name and instructions, and
 * its step's name. Content is not read.
 */
export function list_tenant_files_page(
	db: Db,
	tenant_id: string,
	query: ListQuery,
) {
	return db.with_tenant(tenant_id, (client) =>
		read_list_page<TenantFile>(
			client,
			{
				select: `f.id, f.position, f.resume, f.path, f.name,
				         f.media_type, f.size, f.created_at::text, f.run_id,
				         coalesce(w.name, a.name) AS run_name,
				         r.instructions AS run_instructions, s.name AS step_name`,
				from: `run_files f
				       JOIN runs r ON r.id = f.run_id
				       LEFT JOIN workflows w ON w.id = r.workflow_id
				       LEFT JOIN agents a ON a.id = r.agent_id
				       LEFT JOIN run_steps s ON s.run_id = f.run_id
				        AND s.resume = f.resume AND s.position = f.position`,
				search: [
					'f.name',
					'f.path',
					'f.media_type',
					'w.name',
					'a.name',
					'r.instructions',
					's.name',
				],
				filters: { type: 'f.media_type' },
				sorts: {
					name: 'lower(f.name)',
					run: 'lower(coalesce(w.name, a.name, r.instructions))',
					type: 'f.media_type',
					size: 'f.size',
					created: 'f.created_at',
				},
				order: 'f.created_at DESC, f.path, f.id',
			},
			query,
		),
	);
}

/** One of a run's files with its content; undefined if absent. */
export function get_run_file(
	db: Db,
	tenant_id: string,
	run_id: string,
	file_id: string,
) {
	return db.with_tenant(tenant_id, async (client) => {
		const { rows } = await client.query<
			RunFile & { content: Buffer }
		>(
			`SELECT id, position, resume, path, name, media_type, size, content
			 FROM run_files WHERE run_id = $1 AND id = $2`,
			[run_id, file_id],
		);

		return rows[0];
	});
}

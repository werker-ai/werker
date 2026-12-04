import { randomUUID } from 'node:crypto';
import { expect } from 'vitest';
import { pg_test, test_database, test_run } from '../testing.ts';
import {
	list_run_attachments,
	read_run_attachments,
} from './attachments.ts';
import { cancel_run, finish_run, insert_run } from './runs.ts';

const file = (name: string, text: string) => ({
	name,
	media_type: 'text/plain',
	size: text.length,
	content: Buffer.from(text),
});

pg_test(
	'a queued run keeps its attachments until it finishes',
	async () => {
		const { owner, db, drop } = await test_database();

		try {
			const fixture = await test_run(owner, { status: 'running' });
			const { workspace_id } = fixture;

			const { rows } = await owner.query<{ connection_id: string }>(
				'SELECT connection_id FROM runs WHERE id = $1',
				[fixture.run_id],
			);

			const connection_id = rows[0]!.connection_id;

			const run_id = await insert_run(db, workspace_id, {
				connection_id,
				model_id: 'fixture',
				instructions: 'Sum this',
				workflow: null,
				generate: true,
				attachments: [file('a.csv', '1,2'), file('b.txt', 'hi')],
			});

			expect(
				await list_run_attachments(db, workspace_id, run_id),
			).toEqual([
				{ name: 'a.csv', media_type: 'text/plain', size: 3 },
				{ name: 'b.txt', media_type: 'text/plain', size: 2 },
			]);

			const read = await read_run_attachments(
				db,
				workspace_id,
				run_id,
			);

			expect(read.map((row) => row.content.toString())).toEqual([
				'1,2',
				'hi',
			]);

			// Another workspace sees none of them.
			expect(
				await list_run_attachments(db, randomUUID(), run_id),
			).toEqual([]);

			expect(await cancel_run(db, workspace_id, run_id)).toBe(true);
			expect(
				await read_run_attachments(db, workspace_id, run_id),
			).toEqual([]);
			expect(
				await list_run_attachments(db, workspace_id, run_id),
			).toHaveLength(2);
		} finally {
			await drop();
		}
	},
);

for (const saved of [false, true])
	pg_test(
		`finishing a run clears attachment bytes only after a save (saved: ${saved})`,
		async () => {
			const { owner, db, drop } = await test_database();

			try {
				const { workspace_id, run_id } = await test_run(owner, {
					status: 'running',
					attempts: 1,
				});

				await owner.query(
					`INSERT INTO run_attachments
			   (run_id, workspace_id, position, name, media_type, size, content)
			 VALUES ($1, $2, 0, 'a.txt', 'text/plain', 1, 'a')`,
					[run_id, workspace_id],
				);

				if (saved)
					await owner.query(
						`WITH project AS (INSERT INTO projects (workspace_id, name) VALUES ($1, 'fixture') RETURNING id)
			 INSERT INTO project_saves (workspace_id, run_id, project_id, commit_id) SELECT $1, $2, id, 'fixture' FROM project`,
						[workspace_id, run_id],
					);

				const finished = await finish_run(
					db,
					workspace_id,
					run_id,
					{ status: 'done', result: 'ok', error: null },
					1,
				);

				expect(finished.rowCount).toBe(1);
				expect(
					await read_run_attachments(db, workspace_id, run_id),
				).toHaveLength(saved ? 0 : 1);
			} finally {
				await drop();
			}
		},
	);

pg_test('a name with a folder in it is refused', async () => {
	const { owner, drop } = await test_database();

	try {
		const { workspace_id, run_id } = await test_run(owner);

		await expect(
			owner.query(
				`INSERT INTO run_attachments
				   (run_id, workspace_id, position, name, media_type, size)
				 VALUES ($1, $2, 0, '../x', 'text/plain', 1)`,
				[run_id, workspace_id],
			),
		).rejects.toThrow(/check constraint/);
	} finally {
		await drop();
	}
});
